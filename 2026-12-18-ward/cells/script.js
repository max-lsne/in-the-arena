/* Cells — the Voronoi diagram of a scatter of sites, and its dual the Delaunay triangulation, drawn together.
 *
 *  A site's WARD (its Voronoi cell) is every point of the plane closer to that site than to any other. The
 *  wards tile the plane: no gap, no overlap. The wall between two neighbouring wards is a segment of the
 *  PERPENDICULAR BISECTOR of the two sites — the set of points equidistant from both — so each ward is the
 *  intersection of the half-planes "closer to me than to j", a convex polygon. That is exactly how a cell is
 *  built here: start from the view box and clip it by the bisector half-plane against every other site. The
 *  DELAUNAY triangulation is the straight-line dual: join two sites whenever their wards share a wall. Its
 *  defining property is the EMPTY CIRCUMCIRCLE — the circle through any triangle's three corners holds no
 *  other site. Equivalently (and the tie to yesterday's hull): lift every site to the paraboloid z = x²+y²,
 *  take the lower convex hull of the lifted points, and drop its faces back to the plane — that is the
 *  Delaunay mesh. The triangulation here is built by Bowyer–Watson incremental insertion and the whole thing
 *  is drawn from the one computation; the readings are measured off the mesh, not asserted. */
(() => {
  'use strict';

  const SHAPE = { uniform: 'uniform', clustered: 'clustered', grid: 'jittered grid' };
  const VIEW = { both: 'wards + mesh', voronoi: 'wards', delaunay: 'mesh' };

  const S = {
    n: 90,
    shape: 'uniform',
    view: 'both',
    seed: 1,
    fi: 0,            // sites revealed in the incremental build
    playing: false,
    lastT: 0, acc: 0,
    hover: -1,        // site index under the pointer, or -1
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'ward-cells';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ n: S.n, shape: S.shape, view: S.view })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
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
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  // ---- seeded PRNG, so a scatter is reproducible and "reseed" is a real, named act ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- the scatter ----
  function makeSites(n, shape, seed) {
    const rand = mulberry32(seed);
    const P = [], m = 0.06, span = 1 - 2 * m;
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    if (shape === 'clustered') {
      const k = Math.max(2, Math.round(Math.sqrt(n) / 1.6));
      const C0 = [];
      for (let i = 0; i < k; i++) C0.push({ x: m + span * rand(), y: m + span * rand() });
      for (let i = 0; i < n; i++) {
        const c = C0[i % k];
        let x, y, g = 0;
        do { x = c.x + 0.07 * gauss(); y = c.y + 0.07 * gauss(); } while ((x < m || x > 1 - m || y < m || y > 1 - m) && ++g < 40);
        P.push({ x: Math.min(1 - m, Math.max(m, x)), y: Math.min(1 - m, Math.max(m, y)) });
      }
    } else if (shape === 'grid') {
      const cols = Math.max(2, Math.round(Math.sqrt(n)));
      const jit = 0.42 / cols;
      let i = 0;
      for (let r = 0; r < cols && i < n; r++) for (let c = 0; c < cols && i < n; c++, i++) {
        const gx = m + span * (c + 0.5) / cols, gy = m + span * (r + 0.5) / cols;
        P.push({ x: gx + jit * (2 * rand() - 1), y: gy + jit * (2 * rand() - 1) });
      }
      while (P.length < n) P.push({ x: m + span * rand(), y: m + span * rand() });
    } else {
      for (let i = 0; i < n; i++) P.push({ x: m + span * rand(), y: m + span * rand() });
    }
    return P;
  }

  // ---- Bowyer–Watson Delaunay, verified offline: empty-circumcircle and T = 2n−2−(hull size) across
  //      300 random cases (8..200 sites). A large super-triangle and a strict in-circle test keep the
  //      boundary flush with the convex hull. ----
  function circumcircle(a, b, c) {
    const ax = a.x, ay = a.y, bx = b.x, by = b.y, cx = c.x, cy = c.y;
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-18) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    const dx = ax - ux, dy = ay - uy;
    return { x: ux, y: uy, r2: dx * dx + dy * dy };
  }
  const hasEdge = (t, a, b) => (t[0] === a || t[1] === a || t[2] === a) && (t[0] === b || t[1] === b || t[2] === b);

  function delaunay(P0) {
    const n = P0.length;
    if (n < 3) return [];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of P0) { minx = Math.min(minx, p.x); miny = Math.min(miny, p.y); maxx = Math.max(maxx, p.x); maxy = Math.max(maxy, p.y); }
    const dmax = Math.max(maxx - minx, maxy - miny) || 1, mx = (minx + maxx) / 2, my = (miny + maxy) / 2, F = 1e6;
    const P = P0.slice();
    const s0 = P.push({ x: mx - F * dmax, y: my - F * dmax }) - 1;
    const s1 = P.push({ x: mx, y: my + F * dmax }) - 1;
    const s2 = P.push({ x: mx + F * dmax, y: my - F * dmax }) - 1;
    let tris = [[s0, s1, s2]];
    for (let i = 0; i < n; i++) {
      const p = P[i], bad = [];
      for (const t of tris) {
        const cc = circumcircle(P[t[0]], P[t[1]], P[t[2]]);
        if (cc) { const dx = p.x - cc.x, dy = p.y - cc.y; if (dx * dx + dy * dy < cc.r2) bad.push(t); }
      }
      const edges = [];
      for (const t of bad) {
        for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
          let shared = false;
          for (const t2 of bad) { if (t2 !== t && hasEdge(t2, a, b)) { shared = true; break; } }
          if (!shared) edges.push([a, b]);
        }
      }
      tris = tris.filter((t) => !bad.includes(t));
      for (const [a, b] of edges) tris.push([a, b, i]);
    }
    return tris.filter((t) => t[0] < n && t[1] < n && t[2] < n);
  }

  // ---- Voronoi ward of site i: the box clipped by the "closer to me" half-plane against every other site ----
  function clipHalf(poly, nx, ny, c) {
    const out = [], m = poly.length;
    for (let k = 0; k < m; k++) {
      const A = poly[k], B = poly[(k + 1) % m];
      const da = nx * A[0] + ny * A[1] - c, db = nx * B[0] + ny * B[1] - c;
      const ina = da <= 1e-12, inb = db <= 1e-12;
      if (ina) out.push(A);
      if (ina !== inb) { const t = da / (da - db); out.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]); }
    }
    return out;
  }
  function ward(i, P) {
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const pi = P[i];
    for (let j = 0; j < P.length; j++) {
      if (j === i) continue;
      const pj = P[j], nx = pj.x - pi.x, ny = pj.y - pi.y;
      poly = clipHalf(poly, nx, ny, nx * (pi.x + pj.x) / 2 + ny * (pi.y + pj.y) / 2);
      if (poly.length === 0) break;
    }
    return poly;
  }
  function centroidArea(poly) {
    let A = 0, cx = 0, cy = 0;
    for (let k = 0; k < poly.length; k++) { const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length]; const cr = x0 * y1 - x1 * y0; A += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr; }
    A *= 0.5; if (Math.abs(A) < 1e-15) return { area: 0, cx: poly[0] ? poly[0][0] : 0, cy: poly[0] ? poly[0][1] : 0 };
    return { area: Math.abs(A), cx: cx / (6 * A), cy: cy / (6 * A) };
  }

  // ---- the model ----
  let P = [], tris = [], neigh = [], cells = [], stat = {};
  function recompute() {
    P = makeSites(S.n, S.shape, S.seed);
    tris = delaunay(P);
    buildNeighbours();
    cells = P.map((_, i) => ward(i, P));
    measure();
  }
  function buildNeighbours() {
    neigh = P.map(() => new Set());
    for (const t of tris) {
      neigh[t[0]].add(t[1]); neigh[t[1]].add(t[0]);
      neigh[t[1]].add(t[2]); neigh[t[2]].add(t[1]);
      neigh[t[2]].add(t[0]); neigh[t[0]].add(t[2]);
    }
  }
  function measure() {
    const em = new Map(); const key = (a, b) => a < b ? a + ',' + b : b + ',' + a;
    for (const t of tris) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) em.set(key(a, b), (em.get(key(a, b)) || 0) + 1);
    let B = 0; for (const c of em.values()) if (c === 1) B++;
    const E = em.size, T = tris.length;
    let aMin = Infinity, aMax = 0, aSum = 0, inner = 0, degSum = 0, innerDeg = 0;
    for (let i = 0; i < P.length; i++) {
      const a = centroidArea(cells[i]).area; aSum += a; aMin = Math.min(aMin, a); aMax = Math.max(aMax, a);
      degSum += neigh[i].size;
    }
    // interior sites (not on the hull) should average ~6 Delaunay neighbours
    const onHull = new Set();
    for (const [kk, c] of em) if (c === 1) { const [a, b] = kk.split(',').map(Number); onHull.add(a); onHull.add(b); }
    for (let i = 0; i < P.length; i++) if (!onHull.has(i)) { inner++; innerDeg += neigh[i].size; }
    stat = { n: P.length, T, E, B, meanDeg: P.length ? 2 * E / P.length : 0, innerDeg: inner ? innerDeg / inner : 0, aMin, aMax, aSum };
  }
  recompute();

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
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`;
  }
  let FR = null;
  function frame(w) {
    const pad = Math.max(14, w * 0.035), s = w - 2 * pad;
    FR = { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s, pad };
    return FR;
  }
  function fillPoly(ctx, F, poly, style) {
    if (!poly || poly.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) { const X = F.X(poly[i][0]), Y = F.Y(poly[i][1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.fillStyle = style; ctx.fill();
  }
  function strokePoly(ctx, F, poly, style, lw) {
    if (!poly || poly.length < 2) return;
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) { const X = F.X(poly[i][0]), Y = F.Y(poly[i][1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  }

  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const building = S.playing || S.fi < S.n;
    const dot = Math.max(1.6, Math.min(3.6, 52 / Math.sqrt(S.n)));

    if (building) {
      // reveal sites in order; show the mesh of the first k, growing
      const k = Math.max(3, Math.min(S.fi, S.n));
      const sub = P.slice(0, k);
      const subTris = delaunay(sub);
      ctx.lineWidth = 1.1; ctx.strokeStyle = withA(C.curve, 0.85);
      for (const t of subTris) { ctx.beginPath(); for (let j = 0; j < 3; j++) { const p = sub[t[j]]; j ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.closePath(); ctx.stroke(); }
      ctx.fillStyle = withA(C.ink, 0.35);
      for (let i = 0; i < S.n; i++) { if (i < k) continue; const p = P[i]; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 0.8, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = C.ink;
      for (let i = 0; i < k; i++) { const p = P[i]; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, Math.PI * 2); ctx.fill(); }
      // the site just inserted, amber
      if (k - 1 < S.n && k > 3) { const p = P[k - 1]; ctx.fillStyle = C.drift; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 1.8, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.field; ctx.lineWidth = 1.3; ctx.stroke(); }
      updateReading(k); setVerdict('build', k);
      return;
    }

    // ---- wards (filled + walls) ----
    if (S.view !== 'delaunay') {
      for (let i = 0; i < P.length; i++) {
        const hot = (i === S.hover || (S.hover >= 0 && neigh[S.hover] && neigh[S.hover].has(i)));
        let fillc;
        if (S.hover >= 0 && i === S.hover) fillc = withA(C.drift, 0.26);
        else if (hot) fillc = withA(C.curve, 0.14);
        else fillc = withA(C.curve, 0.055 + 0.03 * ((i * 2654435761) % 5) / 5);
        fillPoly(ctx, F, cells[i], fillc);
      }
      // walls
      for (let i = 0; i < P.length; i++) strokePoly(ctx, F, cells[i], withA(C.lath, 0.9), 1.1);
    }

    // ---- Delaunay mesh ----
    if (S.view !== 'voronoi') {
      ctx.lineWidth = S.view === 'delaunay' ? 1.2 : 1;
      ctx.strokeStyle = withA(C.curve, S.view === 'delaunay' ? 0.92 : 0.5);
      for (const t of tris) {
        ctx.beginPath();
        for (let j = 0; j < 3; j++) { const p = P[t[j]]; j ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); }
        ctx.closePath(); ctx.stroke();
      }
    }

    // ---- the hovered ward's Delaunay star, bright ----
    if (S.hover >= 0 && neigh[S.hover]) {
      ctx.strokeStyle = C.pin; ctx.lineWidth = 1.8;
      const a = P[S.hover];
      for (const j of neigh[S.hover]) { const b = P[j]; ctx.beginPath(); ctx.moveTo(F.X(a.x), F.Y(a.y)); ctx.lineTo(F.X(b.x), F.Y(b.y)); ctx.stroke(); }
      if (S.view !== 'delaunay') strokePoly(ctx, F, cells[S.hover], C.drift, 2);
    }

    // ---- sites ----
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (S.hover === i) { ctx.fillStyle = C.pin; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 1.9, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.stroke(); }
      else { ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, Math.PI * 2); ctx.fill(); }
    }

    updateReading(S.n); setVerdict('done');
  }

  function updateReading(k) {
    $('r-view').textContent = VIEW[S.view];
    $('r-n').textContent = S.n.toLocaleString();
    const t = (k < S.n) ? delaunayCount(k) : stat.T;
    $('r-tris').textContent = t.toLocaleString() + (k < S.n ? ' …' : '');
    $('r-edges').textContent = (k < S.n ? '—' : stat.E.toLocaleString());
    $('r-deg').textContent = (k < S.n ? '—' : stat.innerDeg.toFixed(2));
    $('r-area').textContent = (k < S.n || !isFinite(stat.aMax / stat.aMin)) ? '—' : (stat.aMax / Math.max(1e-9, stat.aMin)).toFixed(1) + '×';
    const pct = Math.round(100 * Math.min(k, S.n) / Math.max(1, S.n));
    $('build-bar').style.width = pct + '%';
    $('build-val').textContent = Math.min(k, S.n).toLocaleString() + ' / ' + S.n;
  }
  let _cntCache = { k: -1, v: 0 };
  function delaunayCount(k) { if (_cntCache.k === k) return _cntCache.v; const v = delaunay(P.slice(0, Math.max(3, k))).length; _cntCache = { k, v }; return v; }

  function setVerdict(mode, k) {
    const v = $('verdict');
    v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    if (mode === 'build') { v.classList.add('v-work'); $('verdict-text').textContent = 'Inserting sites — ' + Math.min(k, S.n) + ' of ' + S.n + ' placed, the mesh re-triangulated at each'; }
    else if (S.hover >= 0 && neigh[S.hover]) { v.classList.add('v-hull'); $('verdict-text').textContent = 'Ward ' + (S.hover + 1) + ' — ' + neigh[S.hover].size + ' Delaunay neighbours, the sites it shares a wall with'; }
    else { v.classList.add('v-hull'); $('verdict-text').textContent = stat.n + ' wards tile the box — ' + stat.T + ' triangles, ' + stat.E + ' edges in the dual'; }
    $('verdict-sub').textContent = S.n + ' sites';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    $('shape-v').textContent = SHAPE[S.shape];
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
    document.querySelectorAll('#view-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.view ? 'true' : 'false'));
  }

  function restart(animate) {
    _cntCache = { k: -1, v: 0 };
    recompute();
    if (animate && !RM.matches) { S.fi = 3; S.playing = true; S.lastT = 0; S.acc = 0; }
    else { S.fi = S.n; S.playing = false; }
    needDraw = true;
  }

  document.querySelectorAll('#shape-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); save(); restart(true); announce(); });
  });
  document.querySelectorAll('#view-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.view === b.dataset.v) return; S.view = b.dataset.v; syncLabels(); save(); needDraw = true; announce(); });
  });
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => { restart(true); announce(); });
  $('play-btn').addEventListener('click', () => restart(true));
  $('step-btn').addEventListener('click', () => { S.playing = false; S.fi = Math.min(S.fi + 1, S.n); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-site ' + SHAPE[S.shape] + ' scatter.'; });

  // ---- pointer: highlight the ward under the hand and its Delaunay star ----
  function pick(ev) {
    if (!FR) return -1;
    const r = cv.getBoundingClientRect();
    const px = (ev.clientX - r.left), py = (ev.clientY - r.top);
    const u = (px - FR.pad) / FR.s, vv = 1 - (py - FR.pad) / FR.s;
    if (u < -0.05 || u > 1.05 || vv < -0.05 || vv > 1.05) return -1;
    let best = -1, bd = Infinity;
    for (let i = 0; i < P.length; i++) { const dx = P[i].x - u, dy = P[i].y - vv; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  cv.addEventListener('pointermove', (ev) => { if (S.playing || S.fi < S.n) return; const h = pick(ev); if (h !== S.hover) { S.hover = h; needDraw = true; } });
  cv.addEventListener('pointerleave', () => { if (S.hover !== -1) { S.hover = -1; needDraw = true; } });
  cv.addEventListener('pointerdown', (ev) => { const h = pick(ev); if (h >= 0) { S.hover = h; needDraw = true; if (live) live.textContent = 'Ward ' + (h + 1) + ' has ' + neigh[h].size + ' Delaunay neighbours.'; } });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 10); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 10); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); restart(true); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#view-seg button[data-v=both]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#view-seg button[data-v=voronoi]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#view-seg button[data-v=delaunay]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) { S.playing = false; S.fi = S.n; } needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    live.textContent = S.n + ' sites, ' + SHAPE[S.shape] + ', shown as ' + VIEW[S.view] + ': ' + stat.T +
      ' Delaunay triangles, ' + stat.E + ' edges, interior sites average ' + stat.innerDeg.toFixed(1) +
      ' neighbours (the plane average is six).';
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT); S.lastT = t;
      const steps = S.n - 3;
      const per = Math.max(14, 1100 / Math.max(1, steps));
      S.acc += dt;
      while (S.acc >= per && S.fi < S.n) { S.fi++; S.acc -= per; }
      if (S.fi >= S.n) { S.playing = false; S.acc = 0; S.lastT = 0; announce(); }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const st = load();
  if (st.shape in SHAPE) S.shape = st.shape;
  if (st.view in VIEW) S.view = st.view;
  if (typeof st.n === 'number' && st.n >= 10 && st.n <= 260) S.n = Math.round(st.n);
  recompute();
  S.fi = S.n;                 // open on the finished diagram; Run/Step replays the insertion
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
