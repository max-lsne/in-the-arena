/* Ward — the Voronoi diagram, built the honest way: not by testing pixels for nearness but by clipping.
 *
 * Each site's ward is the set of points nearer it than any other site. For one rival r, "nearer s than r"
 * is a half-plane bounded by the perpendicular bisector of s and r, because
 *
 *        |x − s|² − |x − r|²  =  2(r − s)·x + (|s|² − |r|²)
 *
 * is LINEAR in x — the quadratic parts cancel. The ward of s is the intersection of one such half-plane
 * per rival, so it is a convex polygon. We get it by starting from the field rectangle and clipping it,
 * rival by rival, against each bisector (Sutherland–Hodgman). Lloyd's relaxation slides each site to its
 * ward's centroid and repeats, settling the scatter toward an even, honeycomb-like centroidal diagram. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const RECT = [{ u: 0, v: 0 }, { u: 1, v: 0 }, { u: 1, v: 1 }, { u: 0, v: 1 }];

  const S = {
    sites: [],          // {u,v} in [0,1]^2
    held: -1,
    shade: 'flat',      // 'flat' | 'area'
    bisect: false,
    drag: -1,
    relaxFrames: 0,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'ambit-ward';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ sites: S.sites, shade: S.shade, bisect: S.bisect, held: S.held })); } catch (_) {} };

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
    const padX = 30, padY = 30;
    const sx = w - 2 * padX, sy = h - 2 * padY;
    return {
      X: (u) => padX + u * sx,
      Y: (v) => padY + (1 - v) * sy,
      invX: (px) => (px - padX) / sx,
      invY: (py) => 1 - (py - padY) / sy,
    };
  }

  // ---- half-plane clip: keep the half of `poly` nearer site s than rival r ----
  function clipHalf(poly, s, r) {
    const nx = 2 * (r.u - s.u), ny = 2 * (r.v - s.v);
    const c = (r.u * r.u + r.v * r.v) - (s.u * s.u + s.v * s.v);   // inside: nx*u+ny*v <= c
    const inside = (p) => nx * p.u + ny * p.v <= c + 1e-12;
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length];
      const ai = inside(A), bi = inside(B);
      if (ai) out.push(A);
      if (ai !== bi) {
        const da = nx * A.u + ny * A.v - c, db = nx * B.u + ny * B.v - c, t = da / (da - db);
        out.push({ u: A.u + (B.u - A.u) * t, v: A.v + (B.v - A.v) * t });
      }
    }
    return out;
  }
  function wardOf(i) {
    let poly = RECT.map((p) => ({ u: p.u, v: p.v }));
    for (let j = 0; j < S.sites.length && poly.length; j++) if (j !== i) poly = clipHalf(poly, S.sites[i], S.sites[j]);
    return poly;
  }
  function allWards() { return S.sites.map((_, i) => wardOf(i)); }

  function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].u * q.v - q.u * p[i].v; } return Math.abs(a) / 2; }
  function centroid(p) {
    let a = 0, cu = 0, cv = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length], cr = p[i].u * q.v - q.u * p[i].v; a += cr; cu += (p[i].u + q.u) * cr; cv += (p[i].v + q.v) * cr; }
    if (Math.abs(a) < 1e-12) { let mu = 0, mv = 0; for (const q of p) { mu += q.u; mv += q.v; } return { u: mu / p.length, v: mv / p.length }; }
    return { u: cu / (3 * a), v: cv / (3 * a) };
  }
  // the rival across each edge of a ward (its Voronoi neighbours), by nearest-other-site at the edge midpoint
  function neighbours(i, poly) {
    const set = new Set();
    for (let e = 0; e < poly.length; e++) {
      const A = poly[e], B = poly[(e + 1) % poly.length], m = { u: (A.u + B.u) / 2, v: (A.v + B.v) / 2 };
      const di = (m.u - S.sites[i].u) ** 2 + (m.v - S.sites[i].v) ** 2;
      let best = -1, bd = 1e9;
      for (let j = 0; j < S.sites.length; j++) { if (j === i) continue; const d = (m.u - S.sites[j].u) ** 2 + (m.v - S.sites[j].v) ** 2; if (d < bd) { bd = d; best = j; } }
      if (best >= 0 && Math.abs(bd - di) < 1e-4) set.add(best);   // a true tie edge, not the field boundary
    }
    return [...set];
  }

  // ---- drawing ----
  let wardsCache = [];
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h);
    const wards = wardsCache = allWards();
    const areas = wards.map(polyArea);
    const maxA = Math.max(1e-6, ...areas);

    // the field rectangle
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(1), F.X(1) - F.X(0), F.Y(0) - F.Y(1));

    // ward fills
    for (let i = 0; i < wards.length; i++) {
      const p = wards[i]; if (p.length < 3) continue;
      const held = (i === S.held);
      const t = S.shade === 'area' ? 0.07 + 0.30 * (1 - areas[i] / maxA) : 0.12;
      ctx.fillStyle = held ? withA(C.curve, 0.30) : withA(C.curve, t);
      ctx.beginPath();
      for (let k = 0; k < p.length; k++) { const X = F.X(p[k].u), Y = F.Y(p[k].v); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.fill();
    }

    // borders
    ctx.lineJoin = 'round';
    for (let i = 0; i < wards.length; i++) {
      const p = wards[i]; if (p.length < 2) continue;
      ctx.strokeStyle = withA(C.curve2, 0.7); ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let k = 0; k < p.length; k++) { const X = F.X(p[k].u), Y = F.Y(p[k].v); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.stroke();
    }

    // the three-ward junctions — spots equally near three sites, where borders meet. These are the
    // Voronoi vertices the march page reads off the weave as triangle circumcentres; drawn faint here so
    // the dual is foreshadowed. A vertex strictly inside the field (not on its edge) is a real junction.
    const seen = new Set();
    for (const p of wards) {
      for (const q of p) {
        if (q.u <= 0.003 || q.u >= 0.997 || q.v <= 0.003 || q.v >= 0.997) continue;
        const key = Math.round(q.u * 500) + ',' + Math.round(q.v * 500);
        if (seen.has(key)) continue; seen.add(key);
        ctx.fillStyle = withA(C.curve2, 0.5);
        ctx.beginPath(); ctx.arc(F.X(q.u), F.Y(q.v), 2.1, 0, TAU); ctx.fill();
      }
    }

    // held ward: spokes to neighbours, and optional bisector lines
    if (S.held >= 0 && S.held < S.sites.length) {
      const i = S.held, s = S.sites[i], nb = neighbours(i, wards[i]);
      if (S.bisect) {
        for (const j of nb) {
          const r = S.sites[j], mx = (s.u + r.u) / 2, my = (s.v + r.v) / 2;
          let dx = -(r.v - s.v), dy = (r.u - s.u); const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
          ctx.strokeStyle = withA(C.drift, 0.55); ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(F.X(mx - dx * 2), F.Y(my - dy * 2)); ctx.lineTo(F.X(mx + dx * 2), F.Y(my + dy * 2)); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      for (const j of nb) {
        const r = S.sites[j];
        ctx.strokeStyle = withA(C.lath, 0.8); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(F.X(s.u), F.Y(s.v)); ctx.lineTo(F.X(r.u), F.Y(r.v)); ctx.stroke();
      }
    }

    // sites
    for (let i = 0; i < S.sites.length; i++) {
      const s = S.sites[i], X = F.X(s.u), Y = F.Y(s.v), on = (i === S.drag), held = (i === S.held);
      ctx.fillStyle = on || held ? C.pin2 : C.pin;
      ctx.beginPath(); ctx.arc(X, Y, held ? 6.5 : 5.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, held ? 6.5 : 5.2, 0, TAU); ctx.stroke();
    }

    updateReading(wards, areas);
    setVerdict();
  }

  // ---- readings ----
  function updateReading(wards, areas) {
    const n = S.sites.length;
    $('r-sites').textContent = n + ' · ' + n;
    if (S.held >= 0 && S.held < n) {
      const nb = neighbours(S.held, wards[S.held]);
      const total = areas.reduce((a, b) => a + b, 0) || 1;
      $('r-held').textContent = 'site ' + (S.held + 1);
      $('r-nbr').textContent = nb.length + (nb.length === 1 ? ' tie' : ' ties');
      $('r-area').textContent = (100 * areas[S.held] / total).toFixed(1) + '%';
    } else {
      $('r-held').textContent = 'none'; $('r-nbr').textContent = '—'; $('r-area').textContent = '—';
    }
    const mn = Math.min(...areas), mx = Math.max(...areas);
    const even = mx > 1e-6 ? mn / mx : 0;
    $('share-bar').style.width = (even * 100).toFixed(1) + '%';
    $('share-val').textContent = even.toFixed(2);
  }
  function setVerdict() {
    const vEl = $('verdict'), n = S.sites.length;
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    if (n <= 2) { vEl.classList.add('v-open'); $('verdict-text').textContent = n === 2 ? 'Two wards, one bisector' : 'One ward, the whole field'; }
    else { vEl.classList.add('v-named'); $('verdict-text').textContent = n + ' wards'; }
    $('verdict-sub').textContent = S.relaxFrames > 0 ? 'relaxing' : (S.held >= 0 ? 'site ' + (S.held + 1) + ' held' : n + ' sites');
  }

  // ---- controls ----
  const sitesEl = $('sites');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('sites-v').textContent = S.sites.length;
    sitesEl.value = S.sites.length; fillSlider(sitesEl, S.sites.length, 2, 24);
    $('bisect-btn').setAttribute('aria-pressed', S.bisect ? 'true' : 'false');
    $('bisect-btn').textContent = S.bisect ? 'Hide bisectors' : 'Show bisectors';
    document.querySelectorAll('#shade button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.shade ? 'true' : 'false'));
  }

  function scatter(n) {
    const d = [];
    for (let i = 0; i < n; i++) d.push({ u: 0.08 + 0.84 * Math.random(), v: 0.08 + 0.84 * Math.random() });
    return d;
  }
  function setCount(n) {
    n = Math.max(2, Math.min(24, n));
    if (n > S.sites.length) { while (S.sites.length < n) S.sites.push({ u: 0.08 + 0.84 * Math.random(), v: 0.08 + 0.84 * Math.random() }); }
    else { S.sites.length = n; if (S.held >= n) S.held = -1; }
  }

  sitesEl.addEventListener('input', () => { setCount(+sitesEl.value); syncLabels(); save(); needDraw = true; announce(); });
  $('relax-btn').addEventListener('click', () => startRelax());
  $('bisect-btn').addEventListener('click', () => { S.bisect = !S.bisect; syncLabels(); save(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.sites = scatter(S.sites.length); S.held = -1; save(); needDraw = true; announce(); });
  document.querySelectorAll('#shade button').forEach((b) => b.addEventListener('click', () => { S.shade = b.dataset.v; syncLabels(); save(); needDraw = true; }));

  // ---- Lloyd relaxation ----
  function lloydStep(frac) {
    const wards = allWards();
    for (let i = 0; i < S.sites.length; i++) {
      if (i === S.drag) continue;
      const c = centroid(wards[i]);
      S.sites[i].u += (c.u - S.sites[i].u) * frac;
      S.sites[i].v += (c.v - S.sites[i].v) * frac;
    }
  }
  function startRelax() {
    if (RM.matches) { for (let k = 0; k < 6; k++) lloydStep(1); save(); needDraw = true; if (live) live.textContent = 'Relaxed: every site moved to the centre of its ward, six steps, settling toward an even diagram.'; return; }
    S.relaxFrames = 90; needDraw = true;
  }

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
  let downAt = null, moved = false;
  function startDrag(e) { const p = pos(e); const i = nearest(p); downAt = p; moved = false; if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) {
    if (S.drag < 0) return;
    const p = pos(e);
    if (downAt && (Math.abs(p.u - downAt.u) > 0.01 || Math.abs(p.v - downAt.v) > 0.01)) moved = true;
    S.sites[S.drag].u = Math.max(0.01, Math.min(0.99, p.u));
    S.sites[S.drag].v = Math.max(0.01, Math.min(0.99, p.v));
    needDraw = true; e.preventDefault();
  }
  function endDrag() {
    if (S.drag < 0) return;
    const i = S.drag; S.drag = -1; cv.style.cursor = 'grab';
    if (!moved) S.held = (S.held === i ? -1 : i);   // a click, not a drag, toggles the held ward
    save(); announce(); needDraw = true;
  }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCount(S.sites.length + 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCount(S.sites.length - 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'l' || e.key === 'L') { e.preventDefault(); startRelax(); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); $('bisect-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
    else if (S.held >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); const d = e.shiftKey ? 0.04 : 0.01, s = S.sites[S.held];
      if (e.key === 'ArrowLeft') s.u = Math.max(0.01, s.u - d);
      if (e.key === 'ArrowRight') s.u = Math.min(0.99, s.u + d);
      if (e.key === 'ArrowUp') s.v = Math.min(0.99, s.v + d);
      if (e.key === 'ArrowDown') s.v = Math.max(0.01, s.v - d);
      save(); needDraw = true;
    }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const n = S.sites.length;
    live.textContent = n <= 1
      ? 'One site: its ward is the whole field.'
      : n + ' sites divide the field into ' + n + ' wards, each the set of points nearer its site than any other. Every border is the perpendicular bisector of two sites.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() {
    if (S.relaxFrames > 0 && !RM.matches) {
      lloydStep(0.12); S.relaxFrames--; needDraw = true;
      if (S.relaxFrames === 0) { save(); if (live) live.textContent = 'Relaxed toward a centroidal diagram: wards of near-equal area, junctions near 120 degrees.'; }
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.sites) && stored.sites.length >= 2 && stored.sites.length <= 24) S.sites = stored.sites.map((p) => ({ u: +p.u, v: +p.v }));
  else S.sites = scatter(12);
  if (stored.shade === 'flat' || stored.shade === 'area') S.shade = stored.shade;
  if (typeof stored.bisect === 'boolean') S.bisect = stored.bisect;
  if (typeof stored.held === 'number' && stored.held < S.sites.length) S.held = stored.held;
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
