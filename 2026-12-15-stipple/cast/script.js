/* Cast — lay the points down. Three ways to scatter n points over a square, and what each costs.
 *
 *  · WHITE NOISE   n points, each an independent uniform draw. Cheap, but the draws clump: some pairs land
 *                  almost on top of each other, and between the clumps are bald patches. No minimum gap.
 *  · JITTERED GRID one point per cell of an m x m lattice, nudged at random inside its cell. A guaranteed
 *                  gap, but the lattice shows through — the eye reads rows and columns, and the spectrum spikes.
 *  · BLUE NOISE    Bridson's dart-throw (2007). Keep an ACTIVE list of recent points; from a random active
 *                  point throw k candidate darts into the annulus [r, 2r]; accept the first that lands at
 *                  least r from every existing point (checked against a background grid, one point per cell,
 *                  cell = r/sqrt 2 so a 5x5 cell window holds every point that could be too close); when a
 *                  point yields no dart in k tries, retire it. The result keeps a true minimum gap of r AND
 *                  stays structureless — the even cloud an engraver, a renderer and a sampler all want.
 *
 * Every point here is placed by the honest algorithm; the MIN GAP reading is the real minimum pairwise
 * distance, measured over the cloud and reported as a fraction of r, not asserted. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const METHOD = { blue: 'Blue noise', grid: 'Jittered grid', white: 'White noise' };

  const S = {
    method: 'blue',    // 'blue' | 'grid' | 'white'
    r: 0.072,          // exclusion radius / target spacing, as a fraction of the field
    disks: true,       // draw each point's forbidden disk
    prog: 1,           // 0..1  how much of the cloud is shown
    playing: false,
    seed: 1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'stipple-cast';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ method: S.method, r: S.r, disks: S.disks })); } catch (_) {} };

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

  // ---- a small seeded PRNG so a cloud is reproducible and "reseed" is a real, named act ----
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
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h: w };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---- Bridson's Poisson-disk sampling on the unit square ----
  function bridson(r, rand) {
    const k = 30;
    const cell = r / Math.SQRT2;
    const gw = Math.ceil(1 / cell) + 1, gh = gw;
    const grid = new Int32Array(gw * gh).fill(-1);
    const pts = [];
    const active = [];
    const gi = (x, y) => Math.floor(y / cell) * gw + Math.floor(x / cell);

    const first = { x: rand(), y: rand() };
    pts.push(first); active.push(0); grid[gi(first.x, first.y)] = 0;

    const far = (x, y) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let j = Math.max(0, cy - 2); j <= Math.min(gh - 1, cy + 2); j++) {
        for (let i = Math.max(0, cx - 2); i <= Math.min(gw - 1, cx + 2); i++) {
          const id = grid[j * gw + i];
          if (id < 0) continue;
          const p = pts[id], dx = p.x - x, dy = p.y - y;
          if (dx * dx + dy * dy < r * r) return false;
        }
      }
      return true;
    };

    while (active.length) {
      const ai = Math.floor(rand() * active.length);
      const p = pts[active[ai]];
      let placed = false;
      for (let t = 0; t < k; t++) {
        const ang = rand() * TAU;
        const rad = r * (1 + rand());           // annulus [r, 2r]
        const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad;
        if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
        if (far(x, y)) {
          pts.push({ x, y }); const id = pts.length - 1;
          active.push(id); grid[gi(x, y)] = id; placed = true; break;
        }
      }
      if (!placed) active.splice(ai, 1);
    }
    return pts;
  }

  function jitteredGrid(m, rand) {
    // jitter within the central half of each cell: breaks the lattice enough to scatter, but keeps a real
    // minimum gap (adjacent cells can approach only to ~r/2) — a fair "gap kept, but patterned" baseline
    const pts = [], f = 0.5, off = (1 - f) / 2;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      pts.push({ x: (i + off + f * rand()) / m, y: (j + off + f * rand()) / m });
    }
    return pts;
  }

  function white(n, rand) {
    const pts = [];
    for (let i = 0; i < n; i++) pts.push({ x: rand(), y: rand() });
    return pts;
  }

  // a shared spatial hash over the current cloud — built once, reused by min-gap and coverage
  function hashPoints(cell) {
    const grid = new Map();
    const key = (i, j) => i * 100003 + j;
    for (let a = 0; a < pts.length; a++) {
      const p = pts[a];
      const kk = key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      const b = grid.get(kk); if (b) b.push(a); else grid.set(kk, [a]);
    }
    return { grid, key };
  }

  // minimum pairwise distance, grid-accelerated so it is exact and cheap even at the fine radii
  function minGap(cell) {
    const { grid, key } = hashPoints(cell);
    let best = Infinity;
    for (let a = 0; a < pts.length; a++) {
      const p = pts[a];
      const ci = Math.floor(p.x / cell), cj = Math.floor(p.y / cell);
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const bucket = grid.get(key(ci + di, cj + dj)); if (!bucket) continue;
        for (const b of bucket) {
          if (b === a) continue;
          const q = pts[b], dx = q.x - p.x, dy = q.y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < best) best = d2;
        }
      }
    }
    return best === Infinity ? 0 : Math.sqrt(best);
  }

  // ---- state built from the controls ----
  let pts = [], gap = 0, fill = 0;
  function build() {
    const rand = mulberry32(S.seed);
    if (S.method === 'blue') {
      pts = bridson(S.r, rand);
    } else if (S.method === 'grid') {
      const m = Math.max(2, Math.round(1 / S.r));
      pts = jitteredGrid(m, rand);
    } else {
      // match the count a blue-noise cloud of this radius would produce, so the comparison is fair
      const ref = bridson(S.r, mulberry32(S.seed * 2 + 7));
      pts = white(ref.length, rand);
    }
    const cell = Math.max(S.r / Math.SQRT2, 1e-3);
    gap = pts.length > 1 ? minGap(cell) : 0;
    fill = coverage(cell);
  }

  // what share of the field lies within r of some point — a crude evenness-of-cover probe
  function coverage(cell) {
    const { grid, key } = hashPoints(cell);
    const G = 48, rad2 = S.r * S.r; let hit = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = (i + 0.5) / G, y = (j + 0.5) / G;
      const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
      let near = false;
      for (let dj = -2; dj <= 2 && !near; dj++) for (let di = -2; di <= 2 && !near; di++) {
        const bucket = grid.get(key(ci + di, cj + dj)); if (!bucket) continue;
        for (const b of bucket) { const q = pts[b], dx = q.x - x, dy = q.y - y; if (dx * dx + dy * dy < rad2) { near = true; break; } }
      }
      if (near) hit++;
    }
    return 100 * hit / (G * G);
  }
  build();

  function frame(w) {
    const pad = Math.max(14, w * 0.035);
    const s = w - 2 * pad;
    return { X: (u) => pad + u * s, Y: (v) => pad + v * s, s, pad };
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);

    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(0), F.s, F.s);

    if (S.method === 'grid') {
      const m = Math.max(2, Math.round(1 / S.r));
      ctx.strokeStyle = withA(C.drift, 0.22); ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < m; i++) {
        const t = i / m;
        ctx.moveTo(F.X(t), F.Y(0)); ctx.lineTo(F.X(t), F.Y(1));
        ctx.moveTo(F.X(0), F.Y(t)); ctx.lineTo(F.X(1), F.Y(t));
      }
      ctx.stroke();
    }

    const shown = Math.max(0, Math.round(S.prog * pts.length));
    const rpx = S.r * F.s;
    const dot = Math.max(1.6, Math.min(4.2, rpx * 0.22));

    if (S.disks) {
      ctx.fillStyle = withA(C.curve, 0.07);
      for (let i = 0; i < shown; i++) {
        const p = pts[i];
        ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), rpx / 2, 0, TAU); ctx.fill();
      }
    }

    ctx.fillStyle = C.ink;
    for (let i = 0; i < shown; i++) {
      const p = pts[i];
      ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, TAU); ctx.fill();
    }

    if (S.prog < 0.999 && shown > 0) {
      const h = pts[shown - 1];
      ctx.fillStyle = C.pin;
      ctx.beginPath(); ctx.arc(F.X(h.x), F.Y(h.y), dot * 1.8, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.stroke();
      if (S.disks) { ctx.strokeStyle = withA(C.pin, 0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(F.X(h.x), F.Y(h.y), rpx, 0, TAU); ctx.stroke(); }
    }

    updateReading(shown);
    setVerdict();
  }

  // ---- readings ----
  function updateReading(shown) {
    $('r-method').textContent = METHOD[S.method];
    $('r-count').textContent = pts.length.toLocaleString();
    const gapR = S.r > 0 ? gap / S.r : 0;
    const gEl = $('r-gap');
    gEl.textContent = (pts.length > 1 ? gapR.toFixed(2) + '×r' : '—');
    gEl.classList.toggle('ok', S.method !== 'white' && gapR > 0.9);
    gEl.classList.toggle('bad', gapR < 0.25);
    $('r-fill').textContent = fill.toFixed(0) + '%';

    const pct = Math.round(100 * shown / Math.max(1, pts.length));
    $('build-bar').style.width = pct + '%';
    $('build-val').textContent = shown.toLocaleString() + ' / ' + pts.length.toLocaleString();
  }

  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-even', 'v-named', 'v-grid', 'v-clump', 'v-rest');
    const gapR = S.r > 0 ? gap / S.r : 0;
    if (S.prog < 0.999) { vEl.classList.add('v-named'); $('verdict-text').textContent = 'Casting — ' + Math.round(S.prog * pts.length) + ' down'; }
    else if (S.method === 'blue') { vEl.classList.add('v-even'); $('verdict-text').textContent = 'Even — nearest pair ' + gapR.toFixed(2) + '×r, none too close'; }
    else if (S.method === 'grid') { vEl.classList.add('v-grid'); $('verdict-text').textContent = 'Lattice — gap ' + gapR.toFixed(2) + '×r kept, but in rows and columns'; }
    else { vEl.classList.add('v-clump'); $('verdict-text').textContent = 'Clumped — nearest pair ' + gapR.toFixed(2) + '×r'; }
    $('verdict-sub').textContent = pts.length + ' pts';
  }

  // ---- controls ----
  const rEl = $('radius');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('radius-v').textContent = S.r.toFixed(3);
    rEl.value = S.r; fillSlider(rEl, S.r, +rEl.min, +rEl.max);
    document.querySelectorAll('#method-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.method ? 'true' : 'false'));
    $('disks-btn').setAttribute('aria-pressed', S.disks ? 'true' : 'false');
    $('disks-btn').textContent = S.disks ? 'Hide disks' : 'Show disks';
  }

  function regen(animate) {
    build();
    if (animate && !RM.matches) { S.prog = 0; S.playing = true; S.lastT = 0; }
    else { S.prog = 1; S.playing = false; }
    needDraw = true;
  }

  document.querySelectorAll('#method-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.method === b.dataset.m) return; S.method = b.dataset.m; syncLabels(); save(); regen(true); announce(); });
  });
  rEl.addEventListener('input', () => { S.r = +rEl.value; syncLabels(); save(); regen(false); announce(); });
  $('disks-btn').addEventListener('click', () => { S.disks = !S.disks; syncLabels(); save(); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; regen(true); if (live) live.textContent = 'Reseeded — a fresh ' + METHOD[S.method].toLowerCase() + ' cloud of ' + pts.length + ' points.'; });
  $('play-btn').addEventListener('click', () => regen(true));

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.r = Math.min(+rEl.max, +(S.r + 0.004).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.r = Math.max(+rEl.min, +(S.r - 0.004).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); $('disks-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#method-seg button[data-m=blue]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#method-seg button[data-m=grid]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#method-seg button[data-m=white]').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); regen(true); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const gapR = S.r > 0 ? (gap / S.r).toFixed(2) : '0';
    live.textContent = METHOD[S.method] + ': ' + pts.length + ' points at spacing r = ' + S.r.toFixed(3) +
      '. Nearest pair ' + gapR + ' times r' +
      (S.method === 'white' ? ' — white noise keeps no minimum gap, so pairs land almost touching.'
       : S.method === 'grid' ? ' — a lattice keeps the gap but the rows and columns show through.'
       : ' — blue noise keeps a true minimum gap and no visible structure.');
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT) / 1000; S.lastT = t;
      S.prog += dt / 1.8;
      if (S.prog >= 1) { S.prog = 1; S.playing = false; S.lastT = 0; if (live) live.textContent = METHOD[S.method] + ' — all ' + pts.length + ' points down.'; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (stored.method === 'blue' || stored.method === 'grid' || stored.method === 'white') S.method = stored.method;
  if (typeof stored.r === 'number' && stored.r >= 0.04 && stored.r <= 0.14) S.r = stored.r;
  if (typeof stored.disks === 'boolean') S.disks = stored.disks;
  build();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
