/* Weave — the Delaunay triangulation, grown point by point and kept true to the empty-circle law.
 *
 * A triangulation is Delaunay when every triangle's circumcircle holds no other site inside it. Built by
 * Bowyer–Watson: to insert a site, delete every triangle whose circumcircle it violates (a connected
 * cavity), then re-join the cavity's boundary edges to the new point. Because the whole mesh is rebuilt
 * each frame from the current sites, dragging a site shows the ties FLIP — the mesh is always the Delaunay
 * one. Delaunay maximises the smallest angle: of all triangulations of the points, it makes the fattest
 * triangles, which the smallest-angle reading tracks. Counts follow Euler: 2n−2−h triangles, 3n−3−h edges,
 * for h sites on the convex hull. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    sites: [],          // {u,v} in [0,1]^2
    circles: 'hover',   // 'hover' | 'all' | 'none'
    hover: -1,          // hovered triangle index
    drag: -1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'ambit-weave';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ sites: S.sites, circles: S.circles })); } catch (_) {} };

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
  function frame(w, h) {
    const padX = 34, padY = 34;
    const sx = w - 2 * padX, sy = h - 2 * padY;
    return { X: (u) => padX + u * sx, Y: (v) => padY + (1 - v) * sy, invX: (px) => (px - padX) / sx, invY: (py) => 1 - (py - padY) / sy };
  }

  // ---- geometry ----
  function circumcircle(a, b, c) {
    const ax = a.u, ay = a.v, bx = b.u, by = b.v, cx = c.u, cy = c.v;
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-14) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    return { u: ux, v: uy, r: Math.hypot(ax - ux, ay - uy) };
  }
  function delaunay(pts) {
    if (pts.length < 3) return [];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of pts) { minx = Math.min(minx, p.u); miny = Math.min(miny, p.v); maxx = Math.max(maxx, p.u); maxy = Math.max(maxy, p.v); }
    const dm = Math.max(maxx - minx, maxy - miny) || 1, mx = (minx + maxx) / 2, my = (miny + maxy) / 2;
    const P = pts.concat([{ u: mx - 20 * dm, v: my - dm }, { u: mx, v: my + 20 * dm }, { u: mx + 20 * dm, v: my - dm }]);
    const si = pts.length;
    let tris = [[si, si + 1, si + 2]];
    for (let ip = 0; ip < pts.length; ip++) {
      const p = P[ip], bad = [];
      for (const t of tris) { const cc = circumcircle(P[t[0]], P[t[1]], P[t[2]]); if (cc && Math.hypot(p.u - cc.u, p.v - cc.v) < cc.r - 1e-9) bad.push(t); }
      const edges = [];
      for (const t of bad) { edges.push([t[0], t[1]], [t[1], t[2]], [t[2], t[0]]); }
      const boundary = edges.filter((e) => edges.filter((f) => (f[0] === e[0] && f[1] === e[1]) || (f[0] === e[1] && f[1] === e[0])).length === 1);
      tris = tris.filter((t) => !bad.includes(t));
      for (const e of boundary) tris.push([e[0], e[1], ip]);
    }
    return tris.filter((t) => t.every((v) => v < si));
  }
  function edgeCount(tris) {
    const set = new Set();
    for (const t of tris) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) set.add(a < b ? a + ',' + b : b + ',' + a);
    return set.size;
  }
  function hullCount(pts) {
    if (pts.length < 3) return pts.length;
    const p = pts.map((q, i) => ({ ...q, i })).sort((a, b) => a.u - b.u || a.v - b.v);
    const cr = (o, a, b) => (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
    const lo = []; for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    const up = []; for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.length + up.length - 2;
  }
  function smallestAngle(tris, pts) {
    let min = 180;
    for (const t of tris) {
      const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
      for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const v1 = { u: q.u - p.u, v: q.v - p.v }, v2 = { u: r.u - p.u, v: r.v - p.v };
        const dot = v1.u * v2.u + v1.v * v2.v, cr = v1.u * v2.v - v1.v * v2.u;
        const ang = Math.abs(Math.atan2(cr, dot)) * 180 / Math.PI;
        if (ang < min) min = ang;
      }
    }
    return min === 180 ? 0 : min;
  }
  function emptyHolds(tris, pts) {
    for (const t of tris) {
      const cc = circumcircle(pts[t[0]], pts[t[1]], pts[t[2]]); if (!cc) continue;
      for (let i = 0; i < pts.length; i++) { if (t.includes(i)) continue; if (Math.hypot(pts[i].u - cc.u, pts[i].v - cc.v) < cc.r - 1e-7) return false; }
    }
    return true;
  }
  function inTri(p, a, b, c) {
    const d1 = (p.u - b.u) * (a.v - b.v) - (a.u - b.u) * (p.v - b.v);
    const d2 = (p.u - c.u) * (b.v - c.v) - (b.u - c.u) * (p.v - c.v);
    const d3 = (p.u - a.u) * (c.v - a.v) - (c.u - a.u) * (p.v - a.v);
    const neg = (d1 < 0) || (d2 < 0) || (d3 < 0), pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    return !(neg && pos);
  }

  // ---- draw ----
  let triCache = [];
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), P = S.sites;
    const tris = triCache = delaunay(P);

    // field rectangle
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(1), F.X(1) - F.X(0), F.Y(0) - F.Y(1));

    // hovered triangle fill
    if (S.hover >= 0 && S.hover < tris.length) {
      const t = tris[S.hover];
      ctx.fillStyle = withA(C.curve, 0.14); ctx.beginPath();
      ctx.moveTo(F.X(P[t[0]].u), F.Y(P[t[0]].v)); ctx.lineTo(F.X(P[t[1]].u), F.Y(P[t[1]].v)); ctx.lineTo(F.X(P[t[2]].u), F.Y(P[t[2]].v)); ctx.closePath(); ctx.fill();
    }

    // circumcircles
    const drawCirc = (t, strong) => {
      const cc = circumcircle(P[t[0]], P[t[1]], P[t[2]]); if (!cc) return;
      const cx = F.X(cc.u), cy = F.Y(cc.v), rr = cc.r * (F.X(1) - F.X(0));
      ctx.strokeStyle = strong ? withA(C.curve, 0.85) : withA(C.curve, 0.22);
      ctx.lineWidth = strong ? 1.6 : 1; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
      if (strong) { ctx.fillStyle = C.curve2; ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, TAU); ctx.fill(); }
    };
    if (S.circles === 'all') for (const t of tris) drawCirc(t, false);
    if (S.circles === 'hover' && S.hover >= 0 && S.hover < tris.length) drawCirc(tris[S.hover], true);
    if (S.circles === 'all' && S.hover >= 0 && S.hover < tris.length) drawCirc(tris[S.hover], true);

    // ties
    ctx.strokeStyle = withA(C.lath, 0.85); ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    for (const t of tris) {
      ctx.beginPath();
      ctx.moveTo(F.X(P[t[0]].u), F.Y(P[t[0]].v)); ctx.lineTo(F.X(P[t[1]].u), F.Y(P[t[1]].v)); ctx.lineTo(F.X(P[t[2]].u), F.Y(P[t[2]].v)); ctx.closePath(); ctx.stroke();
    }

    // sites
    for (let i = 0; i < P.length; i++) {
      const X = F.X(P[i].u), Y = F.Y(P[i].v), on = (i === S.drag);
      ctx.fillStyle = on ? C.pin2 : C.pin; ctx.beginPath(); ctx.arc(X, Y, 5.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 5.2, 0, TAU); ctx.stroke();
    }

    updateReading(tris);
  }

  function updateReading(tris) {
    const n = S.sites.length, P = S.sites;
    $('r-sites').textContent = n;
    if (n < 3) { $('r-tris').textContent = '—'; $('r-hull').textContent = '—'; $('r-ang').textContent = '—'; }
    else {
      $('r-tris').textContent = tris.length + ' · ' + edgeCount(tris);
      $('r-hull').textContent = hullCount(P) + ' sites';
      const ang = smallestAngle(tris, P);
      $('r-ang').textContent = ang.toFixed(1) + '°';
      $('ang-bar').style.width = Math.min(100, ang / 60 * 100).toFixed(0) + '%';
      $('ang-val').textContent = ang.toFixed(1) + '°';
    }
    const ok = n < 3 ? true : emptyHolds(tris, P);
    const rEmpty = $('r-empty');
    rEmpty.textContent = ok ? 'holds' : 'violated';
    rEmpty.className = 'v ' + (ok ? 'ok' : 'bad');
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    if (n < 3) { vEl.classList.add('v-open'); $('verdict-text').textContent = 'Too few to stitch'; $('verdict-sub').textContent = n + ' sites'; }
    else { vEl.classList.add(ok ? 'v-smooth' : 'v-line'); $('verdict-text').textContent = ok ? 'Empty-circle: holds' : 'Empty-circle: violated'; $('verdict-sub').textContent = tris.length + ' triangles'; }
  }

  // ---- controls ----
  const sitesEl = $('sites');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('sites-v').textContent = S.sites.length; sitesEl.value = S.sites.length; fillSlider(sitesEl, S.sites.length, 3, 24);
    $('circ-btn').setAttribute('aria-pressed', S.circles === 'all' ? 'true' : 'false');
    $('circ-btn').textContent = S.circles === 'all' ? 'Hide circles' : 'Show all circles';
    document.querySelectorAll('#circles button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.circles ? 'true' : 'false'));
  }
  function scatter(n) { const d = []; for (let i = 0; i < n; i++) d.push({ u: 0.08 + 0.84 * Math.random(), v: 0.08 + 0.84 * Math.random() }); return d; }
  function setCount(n) {
    n = Math.max(3, Math.min(24, n));
    if (n > S.sites.length) while (S.sites.length < n) S.sites.push({ u: 0.08 + 0.84 * Math.random(), v: 0.08 + 0.84 * Math.random() });
    else S.sites.length = n;
  }
  sitesEl.addEventListener('input', () => { setCount(+sitesEl.value); syncLabels(); save(); needDraw = true; announce(); });
  $('circ-btn').addEventListener('click', () => { S.circles = S.circles === 'all' ? 'hover' : 'all'; syncLabels(); save(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.sites = scatter(S.sites.length); save(); needDraw = true; announce(); });
  document.querySelectorAll('#circles button').forEach((b) => b.addEventListener('click', () => { S.circles = b.dataset.v; syncLabels(); save(); needDraw = true; }));

  // ---- pointer ----
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W, F = frame(BASE_W, BASE_H);
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { u: F.invX(px), v: F.invY(py) };
  }
  function nearest(p) {
    const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9;
    for (let i = 0; i < S.sites.length; i++) { const dx = F.X(S.sites[i].u) - F.X(p.u), dy = F.Y(S.sites[i].v) - F.Y(p.v); const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return bd < 20 * 20 ? best : -1;
  }
  function hoverTri(p) {
    for (let k = 0; k < triCache.length; k++) { const t = triCache[k]; if (inTri(p, S.sites[t[0]], S.sites[t[1]], S.sites[t[2]])) return k; }
    return -1;
  }
  function startDrag(e) { const p = pos(e); const i = nearest(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) {
    const p = pos(e);
    if (S.drag >= 0) {
      S.sites[S.drag].u = Math.max(0.01, Math.min(0.99, p.u)); S.sites[S.drag].v = Math.max(0.01, Math.min(0.99, p.v));
      needDraw = true; e.preventDefault();
    } else {
      const hv = hoverTri(p); if (hv !== S.hover) { S.hover = hv; needDraw = true; }
    }
  }
  function endDrag() { if (S.drag >= 0) { S.drag = -1; cv.style.cursor = 'grab'; save(); announce(); needDraw = true; } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('mouseleave', () => { if (S.hover !== -1) { S.hover = -1; needDraw = true; } });
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCount(S.sites.length + 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCount(S.sites.length - 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); $('circ-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const n = S.sites.length;
    if (n < 3) { live.textContent = n + ' sites — too few to stitch a triangle.'; return; }
    const tris = delaunay(S.sites);
    live.textContent = n + ' sites stitched into ' + tris.length + ' Delaunay triangles, ' + hullCount(S.sites) + ' of them on the convex hull. Every triangle’s circumcircle is empty of the other sites; the smallest angle is ' + smallestAngle(tris, S.sites).toFixed(0) + ' degrees.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.sites) && stored.sites.length >= 3 && stored.sites.length <= 24) S.sites = stored.sites.map((p) => ({ u: +p.u, v: +p.v }));
  else S.sites = scatter(11);
  if (['hover', 'all', 'none'].includes(stored.circles)) S.circles = stored.circles;
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
