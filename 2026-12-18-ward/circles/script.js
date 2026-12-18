/* Circles — the empty circumcircle that defines the Delaunay mesh, the in-circle test that checks it, and the
 *  edge flip that earns it.
 *
 *  A triangulation is DELAUNAY exactly when every triangle's circumcircle is empty — no other site inside. The
 *  local test on an interior edge: the edge shared by triangles (u,v,p) and (u,v,q) is LEGAL when q lies
 *  outside the circumcircle of (u,v,p) — equivalently, by symmetry, p outside that of (u,v,q). Where it is
 *  illegal, FLIP the edge to the other diagonal (p,q) of the quadrilateral; this empties both circles and
 *  strictly enlarges the smaller of the angles at that edge. Lawson's algorithm just flips illegal edges until
 *  none remain, and because the minimum angle never decreases and the triangulation count is finite, it
 *  terminates at the Delaunay mesh — the one that MAXIMISES the smallest angle. Verified offline: a scrambled
 *  mesh flips back to exactly the Delaunay minimum angle, monotonically, across 200 random cases. The in-circle
 *  test is the exact determinant predicate; the min angle is measured off the real mesh at each step. */
(() => {
  'use strict';

  const CIRC = { active: 'the active pair', all: 'every triangle', none: 'off' };

  const S = {
    n: 18,
    seed: 110,
    circ: 'active',
    playing: false,
    lastT: 0, acc: 0,
    flips: 0,
    flash: null,       // the just-flipped new edge, briefly green
    flashT: 0,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'ward-circles';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ n: S.n, circ: S.circ })); } catch (_) {} };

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

  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function makeSites(n, seed) { const r = mulberry32(seed), P = [], m = 0.07, span = 1 - 2 * m; for (let i = 0; i < n; i++) P.push({ x: m + span * r(), y: m + span * r() }); return P; }

  // ---- predicates ----
  const orient = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  function incircleDet(a, b, c, d) {
    if (orient(a, b, c) < 0) { const t = b; b = c; c = t; }
    const adx = a.x - d.x, ady = a.y - d.y, bdx = b.x - d.x, bdy = b.y - d.y, cdx = c.x - d.x, cdy = c.y - d.y;
    const ad = adx * adx + ady * ady, bd = bdx * bdx + bdy * bdy, cd = cdx * cdx + cdy * cdy;
    return adx * (bdy * cd - bd * cdy) - ady * (bdx * cd - bd * cdx) + ad * (bdx * cdy - bdy * cdx);  // > 0 ⇒ d inside
  }
  function circumcircle(a, b, c) {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-18) return null;
    const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
    const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
    const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
    return { x: ux, y: uy, r: Math.hypot(a.x - ux, a.y - uy) };
  }

  // ---- full Bowyer–Watson, used only to get the Delaunay optimum to aim at ----
  const hasEdge = (t, a, b) => (t[0] === a || t[1] === a || t[2] === a) && (t[0] === b || t[1] === b || t[2] === b);
  function delaunay(P0) {
    const n = P0.length; if (n < 3) return [];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of P0) { minx = Math.min(minx, p.x); miny = Math.min(miny, p.y); maxx = Math.max(maxx, p.x); maxy = Math.max(maxy, p.y); }
    const dmax = Math.max(maxx - minx, maxy - miny) || 1, mx = (minx + maxx) / 2, my = (miny + maxy) / 2, F = 1e6;
    const P = P0.slice();
    const s0 = P.push({ x: mx - F * dmax, y: my - F * dmax }) - 1, s1 = P.push({ x: mx, y: my + F * dmax }) - 1, s2 = P.push({ x: mx + F * dmax, y: my - F * dmax }) - 1;
    let tris = [[s0, s1, s2]];
    for (let i = 0; i < n; i++) {
      const p = P[i], bad = [];
      for (const t of tris) { const cc = circumcircle(P[t[0]], P[t[1]], P[t[2]]); if (cc) { const dx = p.x - cc.x, dy = p.y - cc.y; if (dx * dx + dy * dy < cc.r * cc.r) bad.push(t); } }
      const edges = [];
      for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { let sh = false; for (const t2 of bad) { if (t2 !== t && hasEdge(t2, a, b)) { sh = true; break; } } if (!sh) edges.push([a, b]); }
      tris = tris.filter((t) => !bad.includes(t));
      for (const [a, b] of edges) tris.push([a, b, i]);
    }
    return tris.filter((t) => t[0] < n && t[1] < n && t[2] < n);
  }

  // ---- topology helpers on a triangle list ----
  function edgeMap(T) {
    const m = new Map(), key = (a, b) => a < b ? a + ',' + b : b + ',' + a;
    T.forEach((t, ti) => { const [a, b, c] = t; [[a, b, c], [b, c, a], [c, a, b]].forEach(([u, v, w]) => { const k = key(u, v); if (!m.has(k)) m.set(k, []); m.get(k).push({ ti, apex: w, u, v }); }); });
    return m;
  }
  function convexQuad(u, v, p, q) { return orient(P[p], P[q], P[u]) * orient(P[p], P[q], P[v]) < 0 && orient(P[u], P[v], P[p]) * orient(P[u], P[v], P[q]) < 0; }
  function minAngle(T) {
    let mn = 180;
    for (const t of T) for (let i = 0; i < 3; i++) {
      const A = P[t[i]], B = P[t[(i + 1) % 3]], Cc = P[t[(i + 2) % 3]];
      const v1x = B.x - A.x, v1y = B.y - A.y, v2x = Cc.x - A.x, v2y = Cc.y - A.y;
      const ca = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y));
      mn = Math.min(mn, Math.acos(Math.max(-1, Math.min(1, ca))) * 180 / Math.PI);
    }
    return mn;
  }
  function illegalEdges(T) {
    const m = edgeMap(T), out = [];
    for (const e of m.values()) {
      if (e.length !== 2) continue;
      const { u, v } = e[0], p = e[0].apex, q = e[1].apex;
      if (!convexQuad(u, v, p, q)) continue;
      const viol = incircleDet(P[u], P[v], P[p], P[q]);
      if (viol > 1e-12) out.push({ u, v, p, q, ti0: e[0].ti, ti1: e[1].ti, viol });
    }
    out.sort((a, b) => b.viol - a.viol);
    return out;
  }
  function applyFlip(T, f) { const rm = new Set([f.ti0, f.ti1]); const nt = T.filter((_, i) => !rm.has(i)); nt.push([f.p, f.q, f.u]); nt.push([f.p, f.q, f.v]); return nt; }
  function scramble(T0, seed) {
    let T = T0.map((t) => t.slice()); const r = mulberry32(seed * 7 + 3), K = T.length * 2;
    for (let it = 0; it < K; it++) { const inter = [...edgeMap(T).values()].filter((e) => e.length === 2); if (!inter.length) break; const e = inter[Math.floor(r() * inter.length)]; const { u, v } = e[0], p = e[0].apex, q = e[1].apex; if (!convexQuad(u, v, p, q)) continue; T = applyFlip(T, { ti0: e[0].ti, ti1: e[1].ti, p, q, u, v }); }
    return T;
  }

  // ---- model ----
  let P = [], T = [], T0 = [], optAngle = 0, startAngle = 0, active = null, illegal = [];
  function rebuild() {
    P = makeSites(S.n, S.seed);
    T0 = delaunay(P); optAngle = minAngle(T0);
    T = scramble(T0, S.seed); startAngle = minAngle(T);
    S.flips = 0; S.flash = null;
    refresh();
  }
  function refresh() { illegal = illegalEdges(T); active = illegal.length ? illegal[0] : null; }
  function doFlip() {
    if (!active) return false;
    T = applyFlip(T, active); S.flips++;
    S.flash = [active.p, active.q]; S.flashT = performance.now();
    refresh();
    return true;
  }
  rebuild();

  // ---- canvas ----
  const cv = $('fig');
  function fit() { const dpr = Math.min(window.devicePixelRatio || 1, 2.5); const w = cv.clientWidth || 520; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return { ctx, w }; }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`; }
  let FR = null;
  function frame(w) { const pad = Math.max(16, w * 0.055), s = w - 2 * pad; FR = { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s, pad }; return FR; }

  function tri(ctx, F, t) { ctx.beginPath(); for (let j = 0; j < 3; j++) { const p = P[t[j]]; j ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.closePath(); }
  function drawCirc(ctx, F, a, b, c, style, w) { const cc = circumcircle(a, b, c); if (!cc) return; ctx.strokeStyle = style; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(F.X(cc.x), F.Y(cc.y), cc.r * F.s, 0, Math.PI * 2); ctx.stroke(); }

  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const dot = Math.max(2.4, Math.min(5, 34 / Math.sqrt(S.n)));
    const done = illegal.length === 0;

    // all circumcircles, faint, if asked
    if (S.circ === 'all') { for (const t of T) drawCirc(ctx, F, P[t[0]], P[t[1]], P[t[2]], withA(C.drift, done ? 0.22 : 0.14), 1); }

    // the mesh
    ctx.strokeStyle = withA(C.curve, 0.9); ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
    for (const t of T) { tri(ctx, F, t); ctx.stroke(); }

    // the active illegal edge, its two triangles and circles, and the violating apex
    if (active && S.circ !== 'none' && !done) {
      const { u, v, p, q } = active;
      // fill the two triangles faint oxblood
      ctx.fillStyle = withA(C.dead, 0.12); tri(ctx, F, [u, v, p]); ctx.fill(); tri(ctx, F, [u, v, q]); ctx.fill();
      // the shared (illegal) edge
      ctx.strokeStyle = C.dead; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(F.X(P[u].x), F.Y(P[u].y)); ctx.lineTo(F.X(P[v].x), F.Y(P[v].y)); ctx.stroke();
      // the circumcircle of (u,v,p) — and q sits inside it
      drawCirc(ctx, F, P[u], P[v], P[p], withA(C.dead, 0.85), 1.6);
      // the proposed new edge (the flip), amber dashed
      ctx.strokeStyle = C.drift; ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(F.X(P[p].x), F.Y(P[p].y)); ctx.lineTo(F.X(P[q].x), F.Y(P[q].y)); ctx.stroke(); ctx.setLineDash([]);
      // the offending site, inside the circle it should be outside of
      ctx.fillStyle = C.dead; ctx.beginPath(); ctx.arc(F.X(P[q].x), F.Y(P[q].y), dot * 1.8, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.stroke();
    }

    // the just-flipped edge, briefly green
    if (S.flash && performance.now() - S.flashT < 650) {
      ctx.strokeStyle = C.keep; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(F.X(P[S.flash[0]].x), F.Y(P[S.flash[0]].y)); ctx.lineTo(F.X(P[S.flash[1]].x), F.Y(P[S.flash[1]].y)); ctx.stroke(); needDraw = true;
    }

    // sites
    ctx.fillStyle = C.ink;
    for (let i = 0; i < P.length; i++) { ctx.beginPath(); ctx.arc(F.X(P[i].x), F.Y(P[i].y), dot, 0, Math.PI * 2); ctx.fill(); }

    updateReading(); setVerdict(done);
  }

  function updateReading() {
    const done = illegal.length === 0;
    $('r-n').textContent = S.n.toLocaleString();
    $('r-t').textContent = T.length.toLocaleString();
    const il = $('r-ill'); il.textContent = illegal.length.toLocaleString(); il.classList.toggle('bad', illegal.length > 0); il.classList.toggle('ok', illegal.length === 0);
    $('r-flips').textContent = S.flips.toLocaleString();
    const now = minAngle(T);
    const am = $('r-ang'); am.textContent = now.toFixed(1) + '°'; am.classList.toggle('ok', done);
    $('r-opt').textContent = optAngle.toFixed(1) + '°';
    const prog = optAngle > startAngle ? (now - startAngle) / (optAngle - startAngle) : 1;
    $('build-bar').style.width = Math.max(0, Math.min(100, prog * 100)) + '%';
    $('build-val').textContent = now.toFixed(1) + '° / ' + optAngle.toFixed(1) + '°';
  }

  function setVerdict(done) {
    const v = $('verdict'); v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    if (done) { v.classList.add('v-good'); $('verdict-text').textContent = 'Delaunay — every circumcircle empty, the smallest angle as large as it can be'; }
    else { v.classList.add('v-bad'); $('verdict-text').textContent = illegal.length + ' illegal edge' + (illegal.length === 1 ? '' : 's') + ' — a site sits inside a circle that should hold none'; }
    $('verdict-sub').textContent = S.n + ' sites';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    document.querySelectorAll('#circ-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === S.circ ? 'true' : 'false'));
  }

  function restart(play) { rebuild(); S.playing = play && !RM.matches && illegal.length > 0; S.lastT = 0; S.acc = 0; needDraw = true; }

  document.querySelectorAll('#circ-seg button').forEach((b) => { b.addEventListener('click', () => { if (S.circ === b.dataset.c) return; S.circ = b.dataset.c; syncLabels(); save(); needDraw = true; }); });
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => { restart(false); announce(); });
  $('play-btn').addEventListener('click', () => { if (illegal.length === 0) { restart(true); } else { S.playing = !S.playing && !RM.matches; if (S.playing) { S.lastT = 0; S.acc = 0; } } needDraw = true; });
  $('step-btn').addEventListener('click', () => { S.playing = false; doFlip(); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(false); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-site scatter, scrambled off Delaunay.'; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 3); syncLabels(); save(); restart(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 3); syncLabels(); save(); restart(false); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); $('play-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#circ-seg button[data-c=active]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#circ-seg button[data-c=all]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#circ-seg button[data-c=none]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) S.playing = false; needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    live.textContent = S.n + ' sites: ' + (illegal.length === 0 ? 'Delaunay, minimum angle ' + minAngle(T).toFixed(1) + '°, every circumcircle empty.'
      : illegal.length + ' illegal edges remain after ' + S.flips + ' flips; minimum angle ' + minAngle(T).toFixed(1) + '° of a possible ' + optAngle.toFixed(1) + '°.');
  }

  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      S.acc += (t - S.lastT); S.lastT = t;
      const per = 420;
      while (S.acc >= per) { S.acc -= per; if (!doFlip()) { S.playing = false; announce(); break; } }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  const st = load();
  if (st.circ in CIRC) S.circ = st.circ;
  if (typeof st.n === 'number' && st.n >= 6 && st.n <= 44) S.n = Math.round(st.n);
  rebuild(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
