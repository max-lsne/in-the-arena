/* Relax — Lloyd's algorithm: walk every site to the centroid of its own ward, rebuild the wards, and repeat.
 *
 *  One iteration: compute each site's Voronoi ward (the box clipped by the bisector half-plane against every
 *  other site), find the ward's centroid (its centre of area), and move the site there. Rebuilding the wards
 *  and doing it again is a fixed-point iteration — a gradient descent on the quantisation energy
 *  Σ ∫_ward |p − site|² dp — whose fixed point is a CENTROIDAL Voronoi tessellation: every site already at its
 *  own ward's centre. A ragged random cloud settles, step by step, into even, near-hexagonal cells — the blue
 *  noise stipple threw darts for, reached here by relaxation. The mean move per step falls monotonically to
 *  zero; it is measured and plotted, not asserted. Everything is the real centroid of a real clipped ward. */
(() => {
  'use strict';

  const SHAPE = { uniform: 'uniform', clustered: 'clustered', corner: 'one corner' };

  const S = {
    n: 80,
    shape: 'uniform',
    seed: 1,
    iter: 0,
    playing: false,
    lastT: 0, acc: 0,
    hist: [],          // mean drift per iteration
    cv0: null, cvNow: null,  // area coefficient-of-variation, start and now
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const MAXIT = 80, TOL = 6e-5;

  const KEY = 'ward-relax';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ n: S.n, shape: S.shape })); } catch (_) {} };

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

  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function makeSites(n, shape, seed) {
    const rand = mulberry32(seed), P = [], m = 0.05, span = 1 - 2 * m;
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    if (shape === 'clustered') {
      const k = Math.max(2, Math.round(Math.sqrt(n) / 1.6)), C0 = [];
      for (let i = 0; i < k; i++) C0.push({ x: m + span * rand(), y: m + span * rand() });
      for (let i = 0; i < n; i++) { const c = C0[i % k]; let x, y, g = 0; do { x = c.x + 0.06 * gauss(); y = c.y + 0.06 * gauss(); } while ((x < m || x > 1 - m || y < m || y > 1 - m) && ++g < 40); P.push({ x: Math.min(1 - m, Math.max(m, x)), y: Math.min(1 - m, Math.max(m, y)) }); }
    } else if (shape === 'corner') {
      for (let i = 0; i < n; i++) { const x = m + span * rand() * rand(), y = m + span * rand() * rand(); P.push({ x, y }); }  // piled into one corner
    } else {
      for (let i = 0; i < n; i++) P.push({ x: m + span * rand(), y: m + span * rand() });
    }
    return P;
  }

  // ---- ward of site i = box clipped by every bisector half-plane; and its centroid ----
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
    for (let j = 0; j < P.length; j++) { if (j === i) continue; const pj = P[j], nx = pj.x - pi.x, ny = pj.y - pi.y; poly = clipHalf(poly, nx, ny, nx * (pi.x + pj.x) / 2 + ny * (pi.y + pj.y) / 2); if (poly.length === 0) break; }
    return poly;
  }
  function centroidArea(poly) {
    let A = 0, cx = 0, cy = 0;
    for (let k = 0; k < poly.length; k++) { const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length]; const cr = x0 * y1 - x1 * y0; A += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr; }
    A *= 0.5; if (Math.abs(A) < 1e-15) return { area: 0, cx: poly[0] ? poly[0][0] : 0, cy: poly[0] ? poly[0][1] : 0 };
    return { area: Math.abs(A), cx: cx / (6 * A), cy: cy / (6 * A) };
  }
  function areaCV(cells) {
    const a = cells.map((p) => centroidArea(p).area);
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    const varr = a.reduce((s, v) => s + (v - mean) * (v - mean), 0) / a.length;
    return Math.sqrt(varr) / mean;
  }

  // ---- the model: positions mutate each iteration ----
  let P = [], cells = [], cent = [];
  function reset() {
    P = makeSites(S.n, S.shape, S.seed);
    S.iter = 0; S.hist = [];
    recells();
    S.cv0 = areaCV(cells); S.cvNow = S.cv0;
  }
  function recells() { cells = P.map((_, i) => ward(i, P)); cent = cells.map((c) => centroidArea(c)); }
  function step() {
    recells();
    let mv = 0; const next = [];
    for (let i = 0; i < P.length; i++) { const c = cent[i]; const dx = c.cx - P[i].x, dy = c.cy - P[i].y; mv += Math.hypot(dx, dy); next.push({ x: c.cx, y: c.cy }); }
    mv /= P.length;
    P = next; S.iter++;
    S.hist.push(mv);
    recells(); S.cvNow = areaCV(cells);
    return mv;
  }
  reset();

  // ---- canvas ----
  const cv = $('fig'), pl = $('plot');
  function fitC(el, ar) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = el.clientWidth || 520, h = ar ? Math.round(w / ar) : w;
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    const ctx = el.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`; }
  let FR = null;
  function frame(w) { const pad = Math.max(12, w * 0.03), s = w - 2 * pad; FR = { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s, pad }; return FR; }
  function poly(ctx, F, pts, close) { if (!pts || pts.length < 2) return; ctx.beginPath(); for (let i = 0; i < pts.length; i++) { const X = F.X(pts[i][0]), Y = F.Y(pts[i][1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } if (close) ctx.closePath(); }

  function draw() {
    const { ctx, w } = fitC(cv, 1);
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const dot = Math.max(1.8, Math.min(3.8, 52 / Math.sqrt(S.n)));
    const moving = S.playing || (S.iter < MAXIT && lastMove() > TOL);

    // wards, tinted by how even they are (near the mean area → green, far → neutral)
    const meanA = 1 / S.n;
    for (let i = 0; i < P.length; i++) {
      const a = cent[i].area, r = Math.min(1, Math.abs(a - meanA) / meanA);
      poly(ctx, F, cells[i], true); ctx.fillStyle = withA(C.curve, 0.05 + 0.13 * (1 - r)); ctx.fill();
      poly(ctx, F, cells[i], true); ctx.strokeStyle = withA(C.lath, 0.85); ctx.lineWidth = 1; ctx.stroke();
    }

    // move arrows: each site to its ward's centroid, where the next step sends it
    if (moving) {
      ctx.strokeStyle = withA(C.drift, 0.9); ctx.lineWidth = 1.3;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = cent[i]; const dl = Math.hypot(b.cx - a.x, b.cy - a.y); if (dl < 1e-4) continue;
        ctx.beginPath(); ctx.moveTo(F.X(a.x), F.Y(a.y)); ctx.lineTo(F.X(b.cx), F.Y(b.cy)); ctx.stroke();
      }
      // the centroid targets
      ctx.fillStyle = withA(C.drift, 0.9);
      for (let i = 0; i < P.length; i++) { ctx.beginPath(); ctx.arc(F.X(cent[i].cx), F.Y(cent[i].cy), dot * 0.7, 0, Math.PI * 2); ctx.fill(); }
    }

    // sites
    ctx.fillStyle = C.ink;
    for (let i = 0; i < P.length; i++) { ctx.beginPath(); ctx.arc(F.X(P[i].x), F.Y(P[i].y), dot, 0, Math.PI * 2); ctx.fill(); }

    drawPlot();
    updateReading(); setVerdict(moving);
  }

  function drawPlot() {
    const { ctx, w, h } = fitC(pl, 16 / 5);
    ctx.clearRect(0, 0, w, h);
    const padL = 6, padR = 6, padT = 8, padB = 14;
    const H = S.hist;
    // axis baseline
    ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, h - padB); ctx.lineTo(w - padR, h - padB); ctx.stroke();
    if (H.length === 0) { ctx.fillStyle = C.inkFaint; ctx.font = '11px ui-monospace, monospace'; ctx.fillText('mean drift per iteration — step or run to plot', padL + 2, h - padB - 6); return; }
    const n = Math.max(8, H.length), lo = Math.log10(TOL / 2), hi = Math.log10(Math.max(...H, TOL));
    const X = (i) => padL + (w - padL - padR) * (i / Math.max(1, n - 1));
    const Y = (v) => { const t = (Math.log10(Math.max(v, TOL / 2)) - lo) / (hi - lo); return (h - padB) - t * (h - padB - padT); };
    // the drift curve
    ctx.strokeStyle = C.curve; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < H.length; i++) { const x = X(i), y = Y(H[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    // points
    for (let i = 0; i < H.length; i++) { ctx.fillStyle = (i === H.length - 1) ? C.drift : withA(C.curve, 0.8); ctx.beginPath(); ctx.arc(X(i), Y(H[i]), i === H.length - 1 ? 3 : 2, 0, Math.PI * 2); ctx.fill(); }
    // tolerance line
    ctx.strokeStyle = withA(C.keep, 0.7); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padL, Y(TOL)); ctx.lineTo(w - padR, Y(TOL)); ctx.stroke(); ctx.setLineDash([]);
    // labels kept clear of the curve: title top-right (the curve is low there, having descended), step count bottom-right
    ctx.fillStyle = C.inkFaint; ctx.font = '10px ui-monospace, monospace'; ctx.textAlign = 'right';
    ctx.fillText('mean drift / step (log) — settle below the green line', w - padR - 2, padT + 8);
    ctx.textAlign = 'left';
    ctx.fillText(S.iter + (S.iter === 1 ? ' step' : ' steps'), padL + 2, h - padB - 5);
  }

  function lastMove() { return S.hist.length ? S.hist[S.hist.length - 1] : Infinity; }

  function updateReading() {
    $('r-shape').textContent = SHAPE[S.shape];
    $('r-iter').textContent = S.iter.toLocaleString();
    $('r-drift').textContent = S.hist.length ? S.hist[S.hist.length - 1].toExponential(2) : '—';
    $('r-cv0').textContent = S.cv0 != null ? (100 * S.cv0).toFixed(0) + '%' : '—';
    const cvEl = $('r-cv'); cvEl.textContent = S.cvNow != null ? (100 * S.cvNow).toFixed(0) + '%' : '—';
    cvEl.classList.toggle('ok', S.cvNow != null && S.cvNow < S.cv0 * 0.7);
    const settled = S.iter > 0 && lastMove() <= TOL;
    $('r-state').textContent = settled ? 'centroidal — settled' : (S.iter === 0 ? 'the raw scatter' : 'relaxing');
    $('r-state').classList.toggle('ok', settled);
    const prog = S.iter === 0 ? 0 : Math.min(100, Math.round(100 * (Math.log10(S.cv0 / Math.max(1e-6, S.cvNow)) / Math.log10(S.cv0 / 0.1 + 1e-9))));
    $('build-bar').style.width = Math.max(0, Math.min(100, prog)) + '%';
    $('build-val').textContent = 'step ' + S.iter;
  }

  function setVerdict(moving) {
    const v = $('verdict'); v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    const settled = S.iter > 0 && lastMove() <= TOL;
    if (S.iter === 0) { v.classList.add('v-rest'); $('verdict-text').textContent = 'The raw scatter — uneven wards, before any relaxation'; }
    else if (settled) { v.classList.add('v-good'); $('verdict-text').textContent = 'Centroidal — every site sits at its own ward’s centre, the cloud is even'; }
    else { v.classList.add('v-work'); $('verdict-text').textContent = 'Relaxing — step ' + S.iter + ', mean drift ' + lastMove().toExponential(2); }
    $('verdict-sub').textContent = S.n + ' sites';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    $('shape-v').textContent = SHAPE[S.shape];
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
  }

  function restart(play) {
    reset();
    if (play && !RM.matches) { S.playing = true; S.lastT = 0; S.acc = 0; }
    else S.playing = false;
    needDraw = true;
  }

  document.querySelectorAll('#shape-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); save(); restart(true); announce(); });
  });
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => { restart(false); announce(); });
  $('play-btn').addEventListener('click', () => { if (S.iter === 0) restart(true); else { S.playing = !S.playing; if (S.playing) { S.lastT = 0; S.acc = 0; } } needDraw = true; });
  $('step-btn').addEventListener('click', () => { S.playing = false; if (S.iter < MAXIT) { step(); } needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-site ' + SHAPE[S.shape] + ' scatter.'; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 10); syncLabels(); save(); restart(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 10); syncLabels(); save(); restart(false); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); $('play-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=uniform]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=clustered]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=corner]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) S.playing = false; needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const settled = S.iter > 0 && lastMove() <= TOL;
    live.textContent = S.n + ' sites, ' + SHAPE[S.shape] + ': ' + (S.iter === 0 ? 'raw scatter, area spread ' + (100 * S.cv0).toFixed(0) + '%.'
      : 'after ' + S.iter + ' Lloyd steps the area spread fell from ' + (100 * S.cv0).toFixed(0) + '% to ' + (100 * S.cvNow).toFixed(0) + '%, drift ' + lastMove().toExponential(1) + (settled ? ' — settled.' : '.'));
  }

  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT); S.lastT = t;
      S.acc += dt;
      const per = 130;
      while (S.acc >= per) { S.acc -= per; if (S.iter < MAXIT && lastMove() > TOL) step(); else { S.playing = false; announce(); break; } needDraw = true; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  const st = load();
  if (st.shape in SHAPE) S.shape = st.shape;
  if (typeof st.n === 'number' && st.n >= 10 && st.n <= 180) S.n = Math.round(st.n);
  reset(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
