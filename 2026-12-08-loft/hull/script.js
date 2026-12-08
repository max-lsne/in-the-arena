/* Hull — the convex hull a Bézier cannot leave, and the subdivision that flattens the curve onto a polygon.
 *
 * A point of the curve is B(t) = Σ b_i(t) P_i with Bernstein weights b_i(t) ≥ 0 summing to 1 — a convex
 * combination of the control points. So B(t) lies in their CONVEX HULL for every t: the curve is caged by
 * its polygon. The hull is computed here honestly (Andrew's monotone chain), and the points not on it are
 * shown dropping out of the cage.
 *
 * SUBDIVISION: de Casteljau at t keeps its own scaffold. Splitting at t = 1/2, the points down the left
 * edge of the pyramid (L[k][0]) are the left half's control points, the right edge (L[k][last]) the right
 * half's. Recursing to depth d gives 2^d sub-Béziers, each a control polygon that hugs its arc; strung
 * together they are the FLATTENED polygon, which converges to the curve ~second-order (gap ≈ /4 per level).
 * The gap reported is the widest distance from any sub-control-point to the true curve. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;

  const S = { pts: [], depth: 3, showHull: true, nest: false, drag: -1 };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'loft-hull';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ pts: S.pts, depth: S.depth, showHull: S.showHull, nest: S.nest })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = { field: g('--field'), field2: g('--field-2'), rule: g('--rule'), ink: g('--ink'), inkSoft: g('--ink-soft'),
      inkFaint: g('--ink-faint'), lath: g('--lath'), lath2: g('--lath-2'), pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), curve2: g('--curve-2'), keep: g('--keep'), drift: g('--drift'), dead: g('--dead') };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  const cv = $('fig');
  const BASE_W = 520, BASE_H = 460;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE_W, h = w * BASE_H / BASE_W;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`; }
  function frame(w, h) {
    const padX = 40, padY = 40, sx = w - 2 * padX, sy = h - 2 * padY;
    return { X: (u) => padX + u * sx, Y: (v) => padY + (1 - v) * sy, invX: (px) => (px - padX) / sx, invY: (py) => 1 - (py - padY) / sy };
  }

  // ---- geometry ----
  const lerp = (a, b, t) => ({ u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t });
  function bez(P, t) { let cur = P; while (cur.length > 1) { const nx = []; for (let i = 0; i < cur.length - 1; i++) nx.push(lerp(cur[i], cur[i + 1], t)); cur = nx; } return cur[0]; }
  // split at t → [left control pts, right control pts]
  function split(P, t) {
    const left = [], right = []; let cur = P.map((p) => ({ u: p.u, v: p.v }));
    left.push(cur[0]); right.unshift(cur[cur.length - 1]);
    while (cur.length > 1) {
      const nx = []; for (let i = 0; i < cur.length - 1; i++) nx.push(lerp(cur[i], cur[i + 1], t));
      left.push(nx[0]); right.unshift(nx[nx.length - 1]); cur = nx;
    }
    return [left, right];
  }
  // flatness of a subdivided set: max perpendicular distance of a piece's interior control point to the
  // chord joining that piece's ends — the standard renderer flatness criterion.
  function flatness(subs) {
    let m = 0;
    for (const sp of subs) {
      const a = sp[0], b = sp[sp.length - 1], dx = b.u - a.u, dy = b.v - a.v, L = Math.hypot(dx, dy) || 1e-9;
      for (let i = 1; i < sp.length - 1; i++) { const d = Math.abs((sp[i].u - a.u) * dy - (sp[i].v - a.v) * dx) / L; if (d > m) m = d; }
    }
    return m;
  }
  // recursive midpoint subdivision → array of sub-control-polygons
  function subdivide(P, depth) {
    if (depth <= 0) return [P];
    const [l, r] = split(P, 0.5);
    return subdivide(l, depth - 1).concat(subdivide(r, depth - 1));
  }
  // Andrew's monotone chain convex hull; returns hull vertices + which input indices are on it
  function convexHull(pts) {
    const idx = pts.map((p, i) => i).sort((a, b) => pts[a].u - pts[b].u || pts[a].v - pts[b].v);
    if (pts.length <= 2) return { poly: idx.map((i) => pts[i]), on: new Set(idx) };
    const cross = (o, a, b) => (pts[a].u - pts[o].u) * (pts[b].v - pts[o].v) - (pts[a].v - pts[o].v) * (pts[b].u - pts[o].u);
    const lower = [], upper = [];
    for (const i of idx) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
    for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
    const h = lower.slice(0, -1).concat(upper.slice(0, -1));
    return { poly: h.map((i) => pts[i]), on: new Set(h) };
  }

  // ---- derived state, recomputed on change ----
  let D = { curve: [], subs: [], flat: [], gap: 0, hull: null };
  function rebuild() {
    const P = S.pts;
    D.curve = []; for (let j = 0; j <= 300; j++) D.curve.push(bez(P, j / 300));
    D.subs = subdivide(P, S.depth);
    // flattened polygon: all sub control points in order (dedup shared joins)
    D.flat = [];
    for (let s = 0; s < D.subs.length; s++) { const sp = D.subs[s]; for (let i = (s ? 1 : 0); i < sp.length; i++) D.flat.push(sp[i]); }
    // gap: the renderer's flatness — widest perpendicular distance of any piece's control point to its own
    // chord. This is the quantity subdivision drives down (~/4 per level) and the real threshold a curve is
    // flattened against, with no dependence on how finely the true curve happens to be sampled.
    D.gap = flatness(D.subs);
    D.hull = convexHull(P);
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), P = S.pts, n = P.length - 1;

    // convex hull fill
    if (S.showHull && D.hull && D.hull.poly.length >= 2) {
      ctx.beginPath();
      D.hull.poly.forEach((p, i) => { const X = F.X(p.u), Y = F.Y(p.v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.closePath();
      ctx.fillStyle = withA(C.lath, 0.14); ctx.fill();
      ctx.strokeStyle = withA(C.lath, 0.7); ctx.lineWidth = 1.4; ctx.stroke();
    }

    // nested piece hulls
    if (S.nest && S.depth > 0) {
      ctx.lineWidth = 1; ctx.strokeStyle = withA(C.lath2, 0.5);
      for (const sp of D.subs) {
        const hh = convexHull(sp).poly; if (hh.length < 2) continue;
        ctx.beginPath(); hh.forEach((p, i) => { const X = F.X(p.u), Y = F.Y(p.v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.stroke();
      }
    }

    // the flattened (subdivided) polygon, terracotta
    if (S.depth > 0) {
      ctx.strokeStyle = withA(C.pin, 0.85); ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath(); D.flat.forEach((p, i) => { const X = F.X(p.u), Y = F.Y(p.v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
    } else {
      // show the raw control polygon at depth 0
      ctx.strokeStyle = withA(C.pin, 0.6); ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.lineJoin = 'round';
      ctx.beginPath(); P.forEach((p, i) => { const X = F.X(p.u), Y = F.Y(p.v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke(); ctx.setLineDash([]);
    }

    // the true Bézier, teal
    ctx.strokeStyle = C.curve; ctx.lineWidth = 2.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); D.curve.forEach((p, i) => { const X = F.X(p.u), Y = F.Y(p.v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();

    // control points — hollow if they fell off the hull
    for (let i = 0; i <= n; i++) {
      const X = F.X(P[i].u), Y = F.Y(P[i].v), on = (i === S.drag), inHull = !D.hull || D.hull.on.has(i);
      if (inHull) { ctx.fillStyle = on ? C.pin2 : C.pin; ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, TAU); ctx.fill(); ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, TAU); ctx.stroke(); }
      else { ctx.fillStyle = C.field; ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.fill(); ctx.strokeStyle = C.pin; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.stroke(); }
    }
    setVerdict();
  }

  // ---- readings / verdict ----
  const DEG = ['point', 'line', 'quadratic', 'cubic', 'quartic', 'quintic'];
  function updateReading() {
    const n = S.pts.length - 1, seg = Math.pow(2, S.depth);
    $('r-deg').textContent = n + ' · ' + (n <= 1 ? 'line' : DEG[n]);
    const corners = D.hull ? D.hull.poly.length : S.pts.length;
    $('r-hull').textContent = corners + ' of ' + S.pts.length;
    $('r-seg').textContent = seg;
    const g = D.gap, PIXEL = 0.0023;   // ~one pixel across the ~440px-wide square
    $('r-gap').textContent = g < PIXEL ? '≈ 0' : g.toFixed(4);
    // meter: flatness against the whole-square scale (depth-0 flatness runs ~0.6)
    const frac = Math.max(0, Math.min(1, g / 0.6));
    $('g-bar').style.width = Math.max(g < PIXEL ? 1 : 3, frac * 100).toFixed(1) + '%';
    $('g-val').textContent = g < PIXEL ? 'under a pixel' : g.toFixed(4);
    $('depth-v').textContent = S.depth + ' — ' + seg + (seg === 1 ? ' piece' : ' pieces');
  }
  function setVerdict() {
    const vEl = $('verdict'), n = S.pts.length - 1;
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    let cls = 'named', text = 'Inside the hull';
    if (n <= 1) { cls = 'line'; text = 'A straight line — hull is the segment'; }
    else if (S.depth >= 4 || D.gap < 0.004) { cls = 'smooth'; text = 'Flattened onto the curve'; }
    vEl.classList.add('v-' + cls);
    $('verdict-text').textContent = text;
    $('verdict-sub').textContent = S.drag >= 0 ? 'by hand' : (S.pts.length + ' points');
  }

  // ---- controls ----
  const ptsEl = $('pts'), depthEl = $('depth');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('pts-v').textContent = S.pts.length;
    ptsEl.value = S.pts.length; depthEl.value = S.depth;
    fillSlider(ptsEl, S.pts.length, 2, 6); fillSlider(depthEl, S.depth, 0, 6);
    $('hull-btn').setAttribute('aria-pressed', S.showHull ? 'true' : 'false'); $('hull-btn').textContent = S.showHull ? 'Hide hull' : 'Show hull';
    $('nest-btn').setAttribute('aria-pressed', S.nest ? 'true' : 'false');
  }
  function scatter(n) {
    const d = [];
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0.5 : 0.1 + 0.8 * i / (n - 1); const v = 0.3 + Math.random() * 0.45 + (i % 2 ? 0.1 : -0.1); d.push({ u, v: Math.max(0.1, Math.min(0.9, v)) }); }
    return d;
  }

  ptsEl.addEventListener('input', () => {
    const n = +ptsEl.value;
    if (n > S.pts.length) { while (S.pts.length < n) { const a = S.pts[S.pts.length - 1], b = S.pts[S.pts.length - 2] || a; S.pts.push({ u: Math.max(0.05, Math.min(0.95, a.u + (a.u - b.u || 0.18))), v: Math.max(0.1, Math.min(0.9, a.v + (Math.random() * 0.4 - 0.2))) }); } }
    else S.pts.length = n;
    syncLabels(); rebuild(); updateReading(); save(); needDraw = true; announce();
  });
  depthEl.addEventListener('input', () => { S.depth = +depthEl.value; rebuild(); updateReading(); save(); needDraw = true; });
  $('hull-btn').addEventListener('click', () => { S.showHull = !S.showHull; syncLabels(); save(); needDraw = true; });
  $('nest-btn').addEventListener('click', () => { S.nest = !S.nest; syncLabels(); save(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.pts = scatter(S.pts.length); rebuild(); updateReading(); save(); needDraw = true; announce(); });

  // ---- pointer ----
  function pos(e) { const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W, F = frame(BASE_W, BASE_H); const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc, py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc; return { u: F.invX(px), v: F.invY(py) }; }
  function nearest(p) { const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9; for (let i = 0; i < S.pts.length; i++) { const dx = F.X(S.pts[i].u) - F.X(p.u), dy = F.Y(S.pts[i].v) - F.Y(p.v), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return bd < 22 * 22 ? best : -1; }
  function startDrag(e) { const i = nearest(pos(e)); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) { if (S.drag < 0) return; const p = pos(e); S.pts[S.drag].u = Math.max(0.03, Math.min(0.97, p.u)); S.pts[S.drag].v = Math.max(0.05, Math.min(0.95, p.v)); rebuild(); updateReading(); needDraw = true; e.preventDefault(); }
  function endDrag() { if (S.drag >= 0) { S.drag = -1; cv.style.cursor = 'grab'; save(); announce(); needDraw = true; } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowUp') { e.preventDefault(); if (S.depth < 6) { depthEl.value = S.depth + 1; depthEl.dispatchEvent(new Event('input')); } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (S.depth > 0) { depthEl.value = S.depth - 1; depthEl.dispatchEvent(new Event('input')); } }
    else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); $('hull-btn').click(); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); $('nest-btn').click(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (S.pts.length < 6) { ptsEl.value = S.pts.length + 1; ptsEl.dispatchEvent(new Event('input')); } }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); if (S.pts.length > 2) { ptsEl.value = S.pts.length - 1; ptsEl.dispatchEvent(new Event('input')); } }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const n = S.pts.length - 1, corners = D.hull ? D.hull.poly.length : S.pts.length;
    live.textContent = n <= 1 ? 'Two points: the Bézier is the straight line, its hull the segment itself.'
      : 'A ' + DEG[n] + ' Bézier caged in the convex hull of its ' + (n + 1) + ' control points — ' + corners + ' of them corners of the hull. Subdivided ' + S.depth + ' times into ' + Math.pow(2, S.depth) + ' pieces; the flattened polygon sits ' + (D.gap < 0.0023 ? 'on' : D.gap.toFixed(3) + ' from') + ' the curve.';
  }

  // ---- loop (draw-on-demand) ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.pts) && stored.pts.length >= 2 && stored.pts.length <= 6) S.pts = stored.pts.map((p) => ({ u: +p.u, v: +p.v }));
  else S.pts = scatter(4);
  if (typeof stored.depth === 'number') S.depth = Math.max(0, Math.min(6, stored.depth));
  if (typeof stored.showHull === 'boolean') S.showHull = stored.showHull;
  if (typeof stored.nest === 'boolean') S.nest = stored.nest;
  syncLabels(); rebuild(); updateReading(); announce(); draw();
  requestAnimationFrame(tick);
})();
