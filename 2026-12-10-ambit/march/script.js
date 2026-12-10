/* March — the Voronoi wards and the Delaunay weave laid together, and the duality read straight off them.
 *
 * Both figures are computed from the ONE Delaunay triangulation of the sites:
 *   · a Voronoi VERTEX is a triangle's circumcentre (equally far from its three sites);
 *   · a Voronoi EDGE joins the circumcentres of the two triangles that share a Delaunay edge — and is the
 *     perpendicular bisector of that edge, so border and tie cross at a RIGHT ANGLE through the tie's
 *     midpoint. A hull edge has one triangle behind it, so its border is a ray, clipped to the field.
 * The duality is exact: #Voronoi-vertices = #triangles, #Voronoi-edges = #Delaunay-edges, #cells = #sites.
 * And the Euclidean minimum spanning tree — the shortest network joining every site — is always a subgraph
 * of the weave, so Kruskal on the Delaunay edges alone lifts it straight out. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    sites: [],
    layers: 'both',     // 'both' | 'borders' | 'ties'
    tree: false,
    pick: -1,           // picked Delaunay edge index (into edgeList)
    drag: -1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'ambit-march';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ sites: S.sites, layers: S.layers, tree: S.tree })); } catch (_) {} };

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
    const w = cv.clientWidth || BASE_W, h = w * BASE_H / BASE_W;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`; }
  function frame(w, h) { const padX = 34, padY = 34, sx = w - 2 * padX, sy = h - 2 * padY; return { X: (u) => padX + u * sx, Y: (v) => padY + (1 - v) * sy, invX: (px) => (px - padX) / sx, invY: (py) => 1 - (py - padY) / sy }; }

  // ---- geometry ----
  function circumcentre(a, b, c) {
    const ax = a.u, ay = a.v, bx = b.u, by = b.v, cx = c.u, cy = c.v;
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-14) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    return { u: (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, v: (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d };
  }
  function circumR(a, cc) { return Math.hypot(a.u - cc.u, a.v - cc.v); }
  function delaunay(pts) {
    if (pts.length < 3) return [];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of pts) { minx = Math.min(minx, p.u); miny = Math.min(miny, p.v); maxx = Math.max(maxx, p.u); maxy = Math.max(maxy, p.v); }
    const dm = Math.max(maxx - minx, maxy - miny) || 1, mx = (minx + maxx) / 2, my = (miny + maxy) / 2;
    const P = pts.concat([{ u: mx - 20 * dm, v: my - dm }, { u: mx, v: my + 20 * dm }, { u: mx + 20 * dm, v: my - dm }]);
    const si = pts.length; let tris = [[si, si + 1, si + 2]];
    for (let ip = 0; ip < pts.length; ip++) {
      const p = P[ip], bad = [];
      for (const t of tris) { const cc = circumcentre(P[t[0]], P[t[1]], P[t[2]]); if (cc && Math.hypot(p.u - cc.u, p.v - cc.v) < circumR(P[t[0]], cc) - 1e-9) bad.push(t); }
      const edges = [];
      for (const t of bad) edges.push([t[0], t[1]], [t[1], t[2]], [t[2], t[0]]);
      const boundary = edges.filter((e) => edges.filter((f) => (f[0] === e[0] && f[1] === e[1]) || (f[0] === e[1] && f[1] === e[0])).length === 1);
      tris = tris.filter((t) => !bad.includes(t));
      for (const e of boundary) tris.push([e[0], e[1], ip]);
    }
    return tris.filter((t) => t.every((v) => v < si));
  }

  // build everything the page draws from the triangulation
  function build() {
    const P = S.sites, tris = delaunay(P);
    const cc = tris.map((t) => circumcentre(P[t[0]], P[t[1]], P[t[2]]));
    // edge map: key -> { a, b, tris:[k...], opp:[vertex...] }
    const map = new Map();
    tris.forEach((t, k) => {
      const E = [[t[0], t[1], t[2]], [t[1], t[2], t[0]], [t[2], t[0], t[1]]];
      for (const [a, b, o] of E) {
        const key = a < b ? a + ',' + b : b + ',' + a;
        if (!map.has(key)) map.set(key, { a: Math.min(a, b), b: Math.max(a, b), tris: [], opp: [] });
        const m = map.get(key); m.tris.push(k); m.opp.push(o);
      }
    });
    const edgeList = [...map.values()];
    return { tris, cc, edgeList, P };
  }

  // clip segment p->q to the unit field [0,1]^2 (Liang–Barsky); returns {a,b} or null
  function clip(p, q) {
    const dx = q.u - p.u, dy = q.v - p.v;
    let t0 = 0, t1 = 1;
    const P = [-dx, dx, -dy, dy], Q = [p.u - 0, 1 - p.u, p.v - 0, 1 - p.v];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(P[i]) < 1e-12) { if (Q[i] < 0) return null; }
      else { const r = Q[i] / P[i]; if (P[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
    }
    return { a: { u: p.u + t0 * dx, v: p.v + t0 * dy }, b: { u: p.u + t1 * dx, v: p.v + t1 * dy } };
  }
  // the Voronoi segment (or clipped ray) dual to edgeList[i]; returns {seg:{a,b}, bounded} or null
  function voronoiEdge(G, i) {
    const e = G.edgeList[i];
    if (e.tris.length === 2) {
      return { seg: clip(G.cc[e.tris[0]], G.cc[e.tris[1]]), bounded: true };
    }
    // hull edge: ray from the one circumcentre, perpendicular to the tie, away from the opposite vertex
    const k = e.tris[0], o = e.opp[0], a = G.P[e.a], b = G.P[e.b], m = { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
    let dx = -(b.v - a.v), dy = (b.u - a.u); const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const opp = G.P[o]; if ((m.u - opp.u) * dx + (m.v - opp.v) * dy < 0) { dx = -dx; dy = -dy; }
    const far = { u: G.cc[k].u + dx * 100, v: G.cc[k].v + dy * 100 };
    return { seg: clip(G.cc[k], far), bounded: false };
  }

  // Euclidean minimum spanning tree over the Delaunay edges (Kruskal). Returns Set of edgeList indices.
  function mst(G) {
    const n = S.sites.length, idx = G.edgeList.map((e, i) => i);
    const len = (e) => Math.hypot(G.P[e.a].u - G.P[e.b].u, G.P[e.a].v - G.P[e.b].v);
    idx.sort((i, j) => len(G.edgeList[i]) - len(G.edgeList[j]));
    const par = Array.from({ length: n }, (_, i) => i);
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const tree = new Set(); let total = 0, treeLen = 0;
    for (const e of G.edgeList) total += len(e);
    for (const i of idx) { const e = G.edgeList[i], ra = find(e.a), rb = find(e.b); if (ra !== rb) { par[ra] = rb; tree.add(i); treeLen += len(e); } }
    return { tree, treeLen, total };
  }

  // distance from point to a Delaunay edge (segment between its two sites)
  function distToEdge(p, e, P) {
    const a = P[e.a], b = P[e.b], dx = b.u - a.u, dy = b.v - a.v, L2 = dx * dx + dy * dy || 1;
    let t = ((p.u - a.u) * dx + (p.v - a.v) * dy) / L2; t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.u - (a.u + t * dx), p.v - (a.v + t * dy));
  }

  // ---- draw ----
  let Gc = null, treeCache = null;
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), G = Gc = build(), P = G.P;
    treeCache = S.sites.length >= 2 ? mst(G) : null;

    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(1), F.X(1) - F.X(0), F.Y(0) - F.Y(1));
    const showT = S.layers !== 'borders', showB = S.layers !== 'ties';

    // borders (Voronoi)
    if (showB) {
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (let i = 0; i < G.edgeList.length; i++) {
        const ve = voronoiEdge(G, i); if (!ve || !ve.seg) continue;
        ctx.strokeStyle = ve.bounded ? withA(C.curve2, 0.72) : withA(C.drift, 0.6);
        ctx.setLineDash(ve.bounded ? [] : [5, 4]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(F.X(ve.seg.a.u), F.Y(ve.seg.a.v)); ctx.lineTo(F.X(ve.seg.b.u), F.Y(ve.seg.b.v)); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // ties (Delaunay)
    if (showT) {
      for (let i = 0; i < G.edgeList.length; i++) {
        const e = G.edgeList[i];
        ctx.strokeStyle = withA(C.lath, 0.7); ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(F.X(P[e.a].u), F.Y(P[e.a].v)); ctx.lineTo(F.X(P[e.b].u), F.Y(P[e.b].v)); ctx.stroke();
      }
    }

    // spanning tree
    if (S.tree && treeCache) {
      ctx.strokeStyle = C.keep; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      for (const i of treeCache.tree) { const e = G.edgeList[i]; ctx.beginPath(); ctx.moveTo(F.X(P[e.a].u), F.Y(P[e.a].v)); ctx.lineTo(F.X(P[e.b].u), F.Y(P[e.b].v)); ctx.stroke(); }
    }

    // Voronoi vertices (circumcentres), only those inside the field
    if (showB) {
      for (const c of G.cc) { if (!c || c.u < 0 || c.u > 1 || c.v < 0 || c.v > 1) continue; ctx.fillStyle = C.curve; ctx.beginPath(); ctx.arc(F.X(c.u), F.Y(c.v), 2.7, 0, TAU); ctx.fill(); }
    }

    // picked tie + its dual border + right angle
    if (S.pick >= 0 && S.pick < G.edgeList.length) {
      const e = G.edgeList[S.pick], a = P[e.a], b = P[e.b];
      ctx.strokeStyle = C.pin; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(F.X(a.u), F.Y(a.v)); ctx.lineTo(F.X(b.u), F.Y(b.v)); ctx.stroke();
      const ve = voronoiEdge(G, S.pick);
      if (ve && ve.seg) { ctx.strokeStyle = C.curve; ctx.lineWidth = 2.4; ctx.setLineDash(ve.bounded ? [] : [5, 4]); ctx.beginPath(); ctx.moveTo(F.X(ve.seg.a.u), F.Y(ve.seg.a.v)); ctx.lineTo(F.X(ve.seg.b.u), F.Y(ve.seg.b.v)); ctx.stroke(); ctx.setLineDash([]); }
      // right-angle mark at the tie midpoint
      const m = { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
      let ex = b.u - a.u, ey = b.v - a.v; const el = Math.hypot(ex, ey) || 1; ex /= el; ey /= el;
      const px = -ey, py = ex, s = 11, MX = F.X(m.u), MY = F.Y(m.v);
      ctx.strokeStyle = withA(C.ink, 0.55); ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(MX + ex * s, MY - ey * s); ctx.lineTo(MX + ex * s + px * s, MY - ey * s - py * s); ctx.lineTo(MX + px * s, MY - py * s); ctx.stroke();
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(MX, MY, 2, 0, TAU); ctx.fill();
    }

    // sites
    for (let i = 0; i < P.length; i++) {
      const X = F.X(P[i].u), Y = F.Y(P[i].v), on = (i === S.drag);
      ctx.fillStyle = on ? C.pin2 : C.pin; ctx.beginPath(); ctx.arc(X, Y, 5, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 5, 0, TAU); ctx.stroke();
    }

    updateReading(G);
  }

  function updateReading(G) {
    const n = S.sites.length;
    $('r-sites').textContent = n;
    if (n < 3) { $('r-verts').textContent = '—'; $('r-edges').textContent = '—'; }
    else {
      const bounded = G.edgeList.filter((e) => e.tris.length === 2).length;
      $('r-verts').textContent = G.tris.length;
      $('r-edges').textContent = G.edgeList.length + ' · ' + bounded;
    }
    $('r-cross').textContent = S.pick >= 0 ? '90.0° (border ⟂ tie)' : '—';
    if (S.tree && treeCache) {
      const frac = treeCache.total > 1e-9 ? treeCache.treeLen / treeCache.total : 0;
      $('r-tree').textContent = (treeCache.tree.size) + ' edges · ' + (frac * 100).toFixed(0) + '% of ties';
      $('tree-bar').style.width = (frac * 100).toFixed(0) + '%';
      $('tree-val').textContent = (frac * 100).toFixed(0) + '%';
    } else { $('r-tree').textContent = '—'; $('tree-bar').style.width = '0%'; $('tree-val').textContent = '—'; }
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    if (n < 3) { vEl.classList.add('v-open'); $('verdict-text').textContent = 'Too few to lock'; $('verdict-sub').textContent = n + ' sites'; }
    else { vEl.classList.add('v-named'); $('verdict-text').textContent = 'Borders ⟂ ties'; $('verdict-sub').textContent = G.tris.length + ' vertices'; }
  }

  // ---- controls ----
  const sitesEl = $('sites');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('sites-v').textContent = S.sites.length; sitesEl.value = S.sites.length; fillSlider(sitesEl, S.sites.length, 3, 24);
    $('tree-btn').setAttribute('aria-pressed', S.tree ? 'true' : 'false'); $('tree-btn').textContent = S.tree ? 'Drop the tree' : 'Lift the tree';
    document.querySelectorAll('#layers button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.layers ? 'true' : 'false'));
  }
  function scatter(n) { const d = []; for (let i = 0; i < n; i++) d.push({ u: 0.09 + 0.82 * Math.random(), v: 0.09 + 0.82 * Math.random() }); return d; }
  function setCount(n) { n = Math.max(3, Math.min(24, n)); if (n > S.sites.length) while (S.sites.length < n) S.sites.push({ u: 0.09 + 0.82 * Math.random(), v: 0.09 + 0.82 * Math.random() }); else { S.sites.length = n; S.pick = -1; } }
  sitesEl.addEventListener('input', () => { setCount(+sitesEl.value); syncLabels(); save(); needDraw = true; announce(); });
  $('tree-btn').addEventListener('click', () => { S.tree = !S.tree; syncLabels(); save(); needDraw = true; announce(); });
  $('scatter-btn').addEventListener('click', () => { S.sites = scatter(S.sites.length); S.pick = -1; save(); needDraw = true; announce(); });
  document.querySelectorAll('#layers button').forEach((b) => b.addEventListener('click', () => { S.layers = b.dataset.v; syncLabels(); save(); needDraw = true; }));

  // ---- pointer ----
  function pos(e) { const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W, F = frame(BASE_W, BASE_H); const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc, py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc; return { u: F.invX(px), v: F.invY(py) }; }
  function nearestSite(p) { const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9; for (let i = 0; i < S.sites.length; i++) { const dx = F.X(S.sites[i].u) - F.X(p.u), dy = F.Y(S.sites[i].v) - F.Y(p.v); const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return bd < 18 * 18 ? best : -1; }
  function nearestEdge(p) { if (!Gc) return -1; let best = -1, bd = 0.035; for (let i = 0; i < Gc.edgeList.length; i++) { const d = distToEdge(p, Gc.edgeList[i], Gc.P); if (d < bd) { bd = d; best = i; } } return best; }
  function startDrag(e) { const p = pos(e); const i = nearestSite(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) {
    const p = pos(e);
    if (S.drag >= 0) { S.sites[S.drag].u = Math.max(0.01, Math.min(0.99, p.u)); S.sites[S.drag].v = Math.max(0.01, Math.min(0.99, p.v)); needDraw = true; e.preventDefault(); }
    else { const pk = nearestEdge(p); if (pk !== S.pick) { S.pick = pk; needDraw = true; } }
  }
  function endDrag() { if (S.drag >= 0) { S.drag = -1; cv.style.cursor = 'grab'; save(); announce(); needDraw = true; } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('mouseleave', () => { if (S.pick !== -1) { S.pick = -1; needDraw = true; } });
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCount(S.sites.length + 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCount(S.sites.length - 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('tree-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const n = S.sites.length;
    if (n < 3) { live.textContent = n + ' sites — too few to lock the two grids.'; return; }
    const G = build();
    let msg = n + ' sites: ' + G.tris.length + ' Voronoi vertices on the triangles’ circumcentres, ' + G.edgeList.length + ' borders each crossing its tie at a right angle.';
    if (S.tree) { const m = mst(G); msg += ' The minimum spanning tree is ' + m.tree.size + ' of those ties, ' + (m.treeLen / m.total * 100).toFixed(0) + ' percent of their total length.'; }
    live.textContent = msg;
  }

  // ---- loop ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.sites) && stored.sites.length >= 3 && stored.sites.length <= 24) S.sites = stored.sites.map((p) => ({ u: +p.u, v: +p.v }));
  else S.sites = scatter(10);
  if (['both', 'borders', 'ties'].includes(stored.layers)) S.layers = stored.layers;
  if (typeof stored.tree === 'boolean') S.tree = stored.tree;
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
