/* Tone — spend the evenness. Stippling: reproduce a continuous tone with nothing but single dots, dark where
 * they pack and light where they thin. The density of dots IS the tone, so the question is how to place a cloud
 * whose local density tracks a target T(x,y) — and the answer is the whole point of blue noise.
 *
 *  · BLUE (adaptive)   Let the exclusion radius vary across the field: r(p) = r_min / sqrt(T(p)). Dark means a
 *                      small radius and tight packing; light means a large radius and open spacing. Bridson's
 *                      dart-throw run with this varying radius (a candidate is kept only if it clears every
 *                      neighbour by the LARGER of their two radii) lays down a cloud whose density is T, with no
 *                      clumps and no holes — because every point is still placed against all the others.
 *  · WHITE (rejection) Throw uniform darts and keep each with probability T(p), until the count matches. The
 *                      density is right ON AVERAGE, but the draws are independent, so they clump: the same tone,
 *                      blotched — darker and lighter patches the target never asked for.
 *
 * The TONE ERROR is measured, not asserted: bin the field, compare the dots that landed in each bin against the
 * number the target wanted there, and report the root-mean-square miss relative to the mean. Blue noise's cloud
 * is sub-Poisson — steadier than chance — so its error is the lower, and the difference is the difference
 * between a tone and a blotch. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const METHOD = { blue: 'Blue (adaptive)', white: 'White (rejection)' };
  const TARGET = { ramp: 'Ramp', bulb: 'Bulb', band: 'Band' };

  const S = {
    method: 'blue',
    target: 'bulb',
    rmin: 0.019,       // smallest exclusion radius (the darkest regions)
    showTarget: true,
    prog: 1,
    playing: false,
    seed: 1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'stipple-tone';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ method: S.method, target: S.target, rmin: S.rmin, showTarget: S.showTarget })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      lath: g('--lath'), pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), keep: g('--keep'), drift: g('--drift'), dead: g('--dead'),
    };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', readColors);
  const isDark = () => mqD.matches;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- the target tone field: darkness in [0,1] ----
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function T(x, y) {
    if (S.target === 'ramp') return smooth(0.08 + 0.9 * x);
    if (S.target === 'band') { const d = (y - 0.5) / 0.17; return 0.06 + 0.94 * Math.exp(-d * d); }
    // bulb: dark centre, soft falloff
    const dx = x - 0.5, dy = y - 0.5, d = Math.sqrt(dx * dx + dy * dy);
    return 0.05 + 0.95 * smooth(1 - d / 0.60);
  }
  const TMIN = 0.10;
  const rAt = (x, y) => S.rmin / Math.sqrt(Math.max(TMIN, T(x, y)));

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

  // ---- variable-radius Bridson: density tracks the target tone ----
  function adaptive(rand) {
    const rmax = S.rmin / Math.sqrt(TMIN);
    const cell = S.rmin / Math.SQRT2;          // sized to the SMALLEST radius: at most one point per cell
    const gw = Math.ceil(1 / cell) + 1, gh = gw;
    const grid = new Int32Array(gw * gh).fill(-1);
    const span = Math.ceil(rmax / cell) + 1;   // how far neighbours that could conflict may sit
    const pts = [], active = [];
    const gi = (x, y) => Math.floor(y / cell) * gw + Math.floor(x / cell);
    const push = (x, y) => { pts.push({ x, y, r: rAt(x, y) }); const id = pts.length - 1; active.push(id); grid[gi(x, y)] = id; return id; };

    push(rand(), rand());
    const ok = (x, y, rc) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let j = Math.max(0, cy - span); j <= Math.min(gh - 1, cy + span); j++)
        for (let i = Math.max(0, cx - span); i <= Math.min(gw - 1, cx + span); i++) {
          const id = grid[j * gw + i]; if (id < 0) continue;
          const p = pts[id], dx = p.x - x, dy = p.y - y, need = Math.max(rc, p.r);
          if (dx * dx + dy * dy < need * need) return false;
        }
      return true;
    };
    let guard = 0, cap = 20000;
    while (active.length && guard++ < cap) {
      const ai = Math.floor(rand() * active.length), p = pts[active[ai]];
      let placed = false;
      for (let t = 0; t < 30; t++) {
        const ang = rand() * TAU, rad = p.r * (1 + rand());
        const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad;
        if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
        const rc = rAt(x, y);
        if (ok(x, y, rc)) { push(x, y); placed = true; break; }
      }
      if (!placed) active.splice(ai, 1);
    }
    return pts;
  }

  // rejection-sampled white noise to the same target density and the same count
  function rejection(n, rand) {
    const pts = [];
    let guard = 0, cap = n * 400;
    while (pts.length < n && guard++ < cap) {
      const x = rand(), y = rand();
      if (rand() < T(x, y)) pts.push({ x, y });
    }
    return pts;
  }

  // ---- tone error: dots that landed vs dots the target wanted, binned ----
  // size the bins to hold ~12 dots each, so the error reads the blotching (structure at a scale coarser than
  // the dot spacing) rather than the discreteness of one-or-two dots in a bin too fine to mean anything
  function toneError(pts) {
    const G = Math.max(8, Math.min(24, Math.round(Math.sqrt(pts.length / 12))));
    const bin = new Float64Array(G * G), want = new Float64Array(G * G);
    for (const p of pts) { const i = Math.min(G - 1, Math.floor(p.x * G)), j = Math.min(G - 1, Math.floor(p.y * G)); bin[j * G + i]++; }
    let sw = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const w = T((i + 0.5) / G, (j + 0.5) / G); want[j * G + i] = w; sw += w; }
    const N = pts.length;
    let se = 0; const mean = N / (G * G);
    for (let k = 0; k < G * G; k++) { const exp = N * want[k] / sw; const d = bin[k] - exp; se += d * d; }
    const rms = Math.sqrt(se / (G * G));
    return mean > 0 ? rms / mean : 0;     // relative RMS
  }

  // ---- build ----
  let pts = [], err = 0;
  function build() {
    if (S.method === 'blue') {
      pts = adaptive(mulberry32(S.seed));
    } else {
      const ref = adaptive(mulberry32(S.seed));   // match blue's count for a fair comparison
      pts = rejection(ref.length, mulberry32(S.seed * 3 + 11));
    }
    err = pts.length ? toneError(pts) : 0;
  }
  build();

  function frame(w) { const pad = Math.max(10, w * 0.026), s = w - 2 * pad; return { X: (u) => pad + u * s, Y: (v) => pad + v * s, s, pad }; }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);

    if (S.showTarget) {
      const G = 64, dark = isDark();
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const t = T((i + 0.5) / G, (j + 0.5) / G);
        const a = t * (dark ? 0.26 : 0.16);
        ctx.fillStyle = withA(C.ink, a);
        ctx.fillRect(F.X(i / G), F.Y(j / G), F.s / G + 1, F.s / G + 1);
      }
    }
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(0), F.s, F.s);

    const shown = Math.max(0, Math.round(S.prog * pts.length));
    const dot = Math.max(1.3, Math.min(3, F.s * S.rmin * 0.34));
    ctx.fillStyle = C.ink;
    for (let i = 0; i < shown; i++) { const p = pts[i]; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, TAU); ctx.fill(); }

    if (S.prog < 0.999 && shown > 0) {
      const h = pts[shown - 1];
      ctx.fillStyle = C.pin; ctx.beginPath(); ctx.arc(F.X(h.x), F.Y(h.y), dot * 1.9, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.3; ctx.stroke();
    }

    updateReading(shown);
    setVerdict();
  }

  function updateReading(shown) {
    $('r-method').textContent = METHOD[S.method];
    $('r-target').textContent = TARGET[S.target];
    $('r-count').textContent = pts.length.toLocaleString();
    const eEl = $('r-err');
    eEl.textContent = (err * 100).toFixed(0) + '%';
    eEl.classList.toggle('ok', S.method === 'blue');
    eEl.classList.toggle('bad', S.method === 'white');
    const pct = Math.round(100 * shown / Math.max(1, pts.length));
    $('build-bar').style.width = pct + '%';
    $('build-val').textContent = shown.toLocaleString() + ' / ' + pts.length.toLocaleString();
    paintSwatch();
  }

  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-even', 'v-named', 'v-grid', 'v-clump', 'v-rest');
    if (S.prog < 0.999) { vEl.classList.add('v-named'); $('verdict-text').textContent = 'Stippling — ' + Math.round(S.prog * pts.length) + ' dots'; }
    else if (S.method === 'blue') { vEl.classList.add('v-even'); $('verdict-text').textContent = 'Even tone — error ' + (err * 100).toFixed(0) + '%, no blotches'; }
    else { vEl.classList.add('v-clump'); $('verdict-text').textContent = 'Blotchy — error ' + (err * 100).toFixed(0) + '% at the same count'; }
    $('verdict-sub').textContent = TARGET[S.target];
  }

  // paint the target preview strip (a horizontal slice of the tone)
  function paintSwatch() {
    const sw = $('swatch'); if (!sw) return;
    const g = [];
    for (let i = 0; i <= 10; i++) {
      const x = i / 10;
      const t = S.target === 'band' ? T(x, 0.5) : S.target === 'bulb' ? T(x, 0.5) : T(x, 0.5);
      const v = isDark() ? Math.round(17 + (1 - t) * 190) : Math.round(241 - t * 210);
      g.push(`rgb(${v},${v},${v})`);
    }
    sw.style.background = `linear-gradient(to right, ${g.join(',')})`;
  }

  // ---- controls ----
  const rEl = $('rmin');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('rmin-v').textContent = S.rmin.toFixed(3);
    rEl.value = S.rmin; fillSlider(rEl, S.rmin, +rEl.min, +rEl.max);
    document.querySelectorAll('#method-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.method ? 'true' : 'false'));
    document.querySelectorAll('#target-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === S.target ? 'true' : 'false'));
    $('target-btn').setAttribute('aria-pressed', S.showTarget ? 'true' : 'false');
    $('target-btn').textContent = S.showTarget ? 'Hide target' : 'Show target';
  }

  function regen(animate) {
    build();
    if (animate && !RM.matches) { S.prog = 0; S.playing = true; S.lastT = 0; } else { S.prog = 1; S.playing = false; }
    needDraw = true;
  }

  document.querySelectorAll('#method-seg button').forEach((b) => b.addEventListener('click', () => { if (S.method === b.dataset.m) return; S.method = b.dataset.m; syncLabels(); save(); regen(true); announce(); }));
  document.querySelectorAll('#target-seg button').forEach((b) => b.addEventListener('click', () => { if (S.target === b.dataset.t) return; S.target = b.dataset.t; syncLabels(); save(); regen(true); announce(); }));
  rEl.addEventListener('input', () => { S.rmin = +rEl.value; syncLabels(); save(); regen(false); announce(); });
  $('target-btn').addEventListener('click', () => { S.showTarget = !S.showTarget; syncLabels(); save(); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; regen(true); if (live) live.textContent = 'Reseeded — a fresh ' + METHOD[S.method].toLowerCase() + ' stipple of ' + pts.length + ' dots.'; });
  $('play-btn').addEventListener('click', () => regen(true));

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '1') { e.preventDefault(); document.querySelector('#method-seg button[data-m=blue]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#method-seg button[data-m=white]').click(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); S.rmin = Math.min(+rEl.max, +(S.rmin + 0.001).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.rmin = Math.max(+rEl.min, +(S.rmin - 0.001).toFixed(3)); syncLabels(); save(); regen(false); announce(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('target-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); regen(true); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  mqD.addEventListener && mqD.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    live.textContent = METHOD[S.method] + ' on the ' + TARGET[S.target].toLowerCase() + ' target: ' + pts.length + ' dots, tone error ' + (err * 100).toFixed(0) + '%' +
      (S.method === 'blue' ? ' — the density tracks the tone with no clumps.' : ' — the right density on average, but clumped and blotched.');
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT) / 1000; S.lastT = t;
      S.prog += dt / 2.0;
      if (S.prog >= 1) { S.prog = 1; S.playing = false; S.lastT = 0; if (live) live.textContent = METHOD[S.method] + ' — ' + pts.length + ' dots laid down, tone error ' + (err * 100).toFixed(0) + '%.'; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (stored.method === 'blue' || stored.method === 'white') S.method = stored.method;
  if (stored.target === 'ramp' || stored.target === 'bulb' || stored.target === 'band') S.target = stored.target;
  if (typeof stored.rmin === 'number' && stored.rmin >= 0.012 && stored.rmin <= 0.03) S.rmin = stored.rmin;
  if (typeof stored.showTarget === 'boolean') S.showTarget = stored.showTarget;
  build();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
