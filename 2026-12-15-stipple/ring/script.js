/* Ring — the forbidden distance made visible. The pair-correlation function g(r): pick any point, and ask
 * how the number of other points a distance r away compares with pure chance. Divide the real count in a thin
 * annulus of radius r by the count a uniform-random field of the same density would put there, and you have
 * g(r) — one everywhere if the points are placed independently, and anything else is structure.
 *
 *   · WHITE NOISE   g(r) = 1 at every distance. Independent draws have no memory; a second point is as likely
 *                   to sit one radius away as any other — including right on top of the first.
 *   · BLUE NOISE    g(r) = 0 out to the exclusion radius (no pair closer than the gap), rises to a BUMP just
 *                   past it (the preferred neighbour distance), and settles to 1. A hole at short range and no
 *                   spikes — the real-space signature of a low-frequency ("blue") spectrum.
 *   · JITTERED GRID a picket fence of SPIKES at the lattice distances a, a√2, 2a, … — the rows and columns
 *                   the eye reads, written into the statistics.
 *
 * Computed exactly here: every pairwise distance within range is histogrammed, and the count is normalised by
 * the chance expectation annulus by annulus. Only points at least R_max from the field's edge are used as
 * reference centres (their neighbourhoods are entirely inside the field), so the boundary cannot tilt the
 * curve into false structure. No FFT, no model — just the distances, counted. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const METHOD = { blue: 'Blue noise', grid: 'Jittered grid', white: 'White noise' };

  const S = {
    method: 'blue',    // which curve is drawn in front
    r: 0.030,          // spacing — small, so the cloud is large and g(r) comes out smooth
    prog: 1,
    playing: false,
    seed: 1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'stipple-ring';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ method: S.method, r: S.r })); } catch (_) {} };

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

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const cv = $('fig');
  const BASE = 520;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE;
    const h = Math.round(w * 0.72);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---- the three clouds (shared with the cast page's algorithms) ----
  function bridson(r, rand) {
    const k = 30, cell = r / Math.SQRT2;
    const gw = Math.ceil(1 / cell) + 1, gh = gw;
    const grid = new Int32Array(gw * gh).fill(-1);
    const pts = [], active = [];
    const gi = (x, y) => Math.floor(y / cell) * gw + Math.floor(x / cell);
    const first = { x: rand(), y: rand() };
    pts.push(first); active.push(0); grid[gi(first.x, first.y)] = 0;
    const far = (x, y) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let j = Math.max(0, cy - 2); j <= Math.min(gh - 1, cy + 2); j++)
        for (let i = Math.max(0, cx - 2); i <= Math.min(gw - 1, cx + 2); i++) {
          const id = grid[j * gw + i]; if (id < 0) continue;
          const p = pts[id], dx = p.x - x, dy = p.y - y;
          if (dx * dx + dy * dy < r * r) return false;
        }
      return true;
    };
    while (active.length) {
      const ai = Math.floor(rand() * active.length), p = pts[active[ai]];
      let placed = false;
      for (let t = 0; t < k; t++) {
        const ang = rand() * TAU, rad = r * (1 + rand());
        const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad;
        if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
        if (far(x, y)) { pts.push({ x, y }); const id = pts.length - 1; active.push(id); grid[gi(x, y)] = id; placed = true; break; }
      }
      if (!placed) active.splice(ai, 1);
    }
    return pts;
  }
  function jitteredGrid(m, rand) {
    const pts = [], f = 0.5, off = (1 - f) / 2;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) pts.push({ x: (i + off + f * rand()) / m, y: (j + off + f * rand()) / m });
    return pts;
  }
  function white(n, rand) { const pts = []; for (let i = 0; i < n; i++) pts.push({ x: rand(), y: rand() }); return pts; }

  // ---- g(r): pairwise distances, normalised by the chance expectation, interior reference points only ----
  function gofr(pts, rUnit) {
    const Rmax = Math.min(0.46, 4.2 * rUnit);
    const nb = 56, dr = Rmax / nb;
    const counts = new Float64Array(nb);
    const cell = Rmax, gw = Math.max(1, Math.ceil(1 / cell));
    const grid = new Map(), key = (i, j) => i * 100003 + j;
    for (let a = 0; a < pts.length; a++) {
      const p = pts[a], kk = key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      const b = grid.get(kk); if (b) b.push(a); else grid.set(kk, [a]);
    }
    let nref = 0;
    for (let a = 0; a < pts.length; a++) {
      const p = pts[a];
      if (p.x < Rmax || p.x > 1 - Rmax || p.y < Rmax || p.y > 1 - Rmax) continue;
      nref++;
      const ci = Math.floor(p.x / cell), cj = Math.floor(p.y / cell);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const bucket = grid.get(key(ci + di, cj + dj)); if (!bucket) continue;
        for (const b of bucket) {
          if (b === a) continue;
          const q = pts[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < Rmax) { const kk = Math.floor(d / dr); if (kk < nb) counts[kk]++; }
        }
      }
    }
    const rho = pts.length; // density on the unit square
    const g = new Float64Array(nb);
    for (let k = 0; k < nb; k++) {
      const annulus = Math.PI * dr * dr * (2 * k + 1);
      const expected = nref * rho * annulus;
      g[k] = expected > 0 ? counts[k] / expected : 0;
    }
    return { g, dr, nb, Rmax, nref, n: pts.length };
  }

  // ---- build all three ----
  let clouds = {}, G = {}, meta = {};
  function build() {
    const seedA = mulberry32(S.seed);
    clouds.blue = bridson(S.r, seedA);
    const n = clouds.blue.length;
    const m = Math.max(2, Math.round(Math.sqrt(n)));
    clouds.grid = jitteredGrid(m, mulberry32(S.seed * 7 + 3));
    clouds.white = white(n, mulberry32(S.seed * 13 + 5));
    G.blue = gofr(clouds.blue, S.r);
    G.grid = gofr(clouds.grid, S.r);
    G.white = gofr(clouds.white, S.r);
    meta = { Rmax: G.blue.Rmax, dr: G.blue.dr, nb: G.blue.nb, xMax: G.blue.Rmax / S.r };
  }
  build();

  // read features off a g(r) curve, distances expressed in units of r
  function features(res, rUnit) {
    const { g, dr, nb } = res;
    let rise = 0;
    for (let k = 0; k < nb; k++) { if (g[k] >= 0.5) { rise = (k + 0.5) * dr / rUnit; break; } }
    let peak = 0, peakAt = 0;
    for (let k = 0; k < nb; k++) { if (g[k] > peak) { peak = g[k]; peakAt = (k + 0.5) * dr / rUnit; } }
    // far-field average over the outer quarter
    let s = 0, c = 0;
    for (let k = Math.floor(nb * 0.75); k < nb; k++) { s += g[k]; c++; }
    const far = c ? s / c : 0;
    return { rise, peak, peakAt, far };
  }

  // ---- drawing the chart ----
  const PAD = { l: 44, r: 14, t: 16, b: 34 };
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const plotW = w - PAD.l - PAD.r, plotH = h - PAD.t - PAD.b;
    const xMax = meta.xMax, yMax = 2.6;
    const X = (xr) => PAD.l + (xr / xMax) * plotW;      // xr in units of r
    const Y = (g) => PAD.t + (1 - Math.min(g, yMax) / yMax) * plotH;

    // frame
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(PAD.l, PAD.t, plotW, plotH);

    // y gridlines at g = 1, 2
    ctx.font = '11px ui-monospace, monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    for (let gy = 0; gy <= 2; gy++) {
      const yy = Y(gy);
      ctx.strokeStyle = gy === 1 ? withA(C.ink, 0.28) : withA(C.rule, 0.9);
      ctx.setLineDash(gy === 1 ? [4, 4] : []); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(PAD.l, yy); ctx.lineTo(PAD.l + plotW, yy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = withA(C.inkFaint, 1); ctx.fillText(gy.toFixed(0), PAD.l - 7, yy);
    }
    // the chance level g = 1, labelled
    ctx.fillStyle = withA(C.ink, 0.5); ctx.textAlign = 'left';
    ctx.fillText('chance', PAD.l + 6, Y(1) - 9);

    // x ticks at integer multiples of r, and the exclusion radius x = 1 marked
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let xr = 1; xr <= Math.floor(xMax); xr++) {
      const xx = X(xr);
      ctx.strokeStyle = xr === 1 ? withA(C.curve, 0.55) : withA(C.rule, 0.9);
      ctx.setLineDash(xr === 1 ? [3, 3] : []); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(xx, PAD.t); ctx.lineTo(xx, PAD.t + plotH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = xr === 1 ? withA(C.curve2, 1) : withA(C.inkFaint, 1);
      ctx.fillText(xr + 'r', xx, PAD.t + plotH + 6);
    }
    // axis titles
    ctx.fillStyle = withA(C.inkSoft, 1); ctx.textAlign = 'center';
    ctx.fillText('distance ÷ r', PAD.l + plotW / 2, PAD.t + plotH + 19);
    ctx.save(); ctx.translate(13, PAD.t + plotH / 2); ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle'; ctx.fillText('g(r)', 0, 0); ctx.restore();

    // the three curves, selected one in front
    const order = ['white', 'grid', 'blue'].sort((a, b) => (a === S.method ? 1 : 0) - (b === S.method ? 1 : 0));
    const col = { blue: C.keep, grid: C.drift, white: C.dead };
    const reveal = meta.xMax * S.prog;
    for (const key of order) {
      const front = key === S.method;
      const res = G[key];
      ctx.strokeStyle = withA(col[key], front ? 1 : 0.32);
      ctx.lineWidth = front ? 2.4 : 1.4;
      ctx.lineJoin = 'round'; ctx.beginPath();
      let started = false;
      for (let k = 0; k < res.nb; k++) {
        const xr = (k + 0.5) * res.dr / S.r;
        if (xr > reveal) break;
        const px = X(xr), py = Y(res.g[k]);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    updateReading();
    setVerdict();
  }

  function updateReading() {
    const f = features(G[S.method], S.r);
    $('r-method').textContent = METHOD[S.method];
    $('r-points').textContent = G[S.method].n.toLocaleString();
    const riseEl = $('r-rise');
    riseEl.textContent = S.method === 'white' ? '≈ 0 (none)' : f.rise.toFixed(2) + '×r';
    riseEl.classList.toggle('ok', S.method === 'blue');
    riseEl.classList.toggle('bad', S.method === 'white');
    $('r-peak').textContent = f.peak.toFixed(2) + ' at ' + f.peakAt.toFixed(2) + '×r';
    $('r-far').textContent = f.far.toFixed(2);
    $('cap-n').textContent = G[S.method].n.toLocaleString();
    $('cap-ref').textContent = G[S.method].nref.toLocaleString();
  }

  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-even', 'v-named', 'v-grid', 'v-clump', 'v-rest');
    const f = features(G[S.method], S.r);
    if (S.method === 'blue') { vEl.classList.add('v-even'); $('verdict-text').textContent = 'A hole to ' + f.rise.toFixed(2) + 'r, then a bump of ' + f.peak.toFixed(2); }
    else if (S.method === 'grid') { vEl.classList.add('v-grid'); $('verdict-text').textContent = 'Spikes at the lattice — peak ' + f.peak.toFixed(2) + ' at ' + f.peakAt.toFixed(2) + 'r'; }
    else { vEl.classList.add('v-clump'); $('verdict-text').textContent = 'Flat at one — no structure, pairs at any distance'; }
    $('verdict-sub').textContent = METHOD[S.method];
  }

  // ---- controls ----
  const rEl = $('radius');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('radius-v').textContent = S.r.toFixed(3);
    rEl.value = S.r; fillSlider(rEl, S.r, +rEl.min, +rEl.max);
    document.querySelectorAll('#method-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.method ? 'true' : 'false'));
  }

  function replot(animate) {
    if (animate && !RM.matches) { S.prog = 0; S.playing = true; S.lastT = 0; } else { S.prog = 1; S.playing = false; }
    needDraw = true;
  }
  function regen(animate) { build(); replot(animate); }

  document.querySelectorAll('#method-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.method === b.dataset.m) return; S.method = b.dataset.m; syncLabels(); save(); replot(true); announce(); });
  });
  rEl.addEventListener('input', () => { S.r = +rEl.value; syncLabels(); save(); regen(false); announce(); });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; regen(true); if (live) live.textContent = 'Reseeded — three fresh clouds, g(r) recomputed.'; });
  $('play-btn').addEventListener('click', () => replot(true));

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '1') { e.preventDefault(); document.querySelector('#method-seg button[data-m=blue]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#method-seg button[data-m=grid]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#method-seg button[data-m=white]').click(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); S.r = Math.min(+rEl.max, +(S.r + 0.002).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.r = Math.max(+rEl.min, +(S.r - 0.002).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); replot(true); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const f = features(G[S.method], S.r);
    live.textContent = METHOD[S.method] + ', ' + G[S.method].n + ' points: ' +
      (S.method === 'white' ? 'g(r) is flat at one — pairs fall at every distance, including almost zero, so there is no structure.'
       : S.method === 'grid' ? 'g(r) spikes at the lattice distances, peaking at ' + f.peak.toFixed(2) + ' near ' + f.peakAt.toFixed(2) + ' times r.'
       : 'g(r) is zero out to about ' + f.rise.toFixed(2) + ' times r, rises to a bump of ' + f.peak.toFixed(2) + ', then settles to one.');
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT) / 1000; S.lastT = t;
      S.prog += dt / 1.3;
      if (S.prog >= 1) { S.prog = 1; S.playing = false; S.lastT = 0; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (stored.method === 'blue' || stored.method === 'grid' || stored.method === 'white') S.method = stored.method;
  if (typeof stored.r === 'number' && stored.r >= 0.02 && stored.r <= 0.05) S.r = stored.r;
  build();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
