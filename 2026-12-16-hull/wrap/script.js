/* Wrap — build the convex hull two honest ways, both resting on one primitive: the sign of a turn.
 *
 *  ORIENTATION(a,b,c) = (b.x-a.x)(c.y-a.y) - (b.y-a.y)(c.x-a.x)
 *      > 0  the path a→b→c turns LEFT  (counter-clockwise)
 *      < 0  it turns RIGHT (clockwise)
 *      = 0  the three are collinear
 *  No distances, no angles, no square roots — a cross product, exact in careful arithmetic.
 *
 *  · GIFT-WRAPPING (Jarvis march, 1973)   start at the leftmost point; for the next vertex keep the point
 *      that leaves every other to the right of the ray from here — one full pass of the set per hull vertex,
 *      O(n·h). Output-sensitive: cheap when few points are on the hull, O(n²) when nearly all are.
 *  · SORTED SCAN (Andrew's monotone chain, 1979)   sort by x; walk building the lower then the upper chain,
 *      popping any vertex whose last three make a non-left turn. The sort dominates: O(n log n), whatever h.
 *
 *  The hull is built by the algorithm itself; the TURN TESTS reading counts the orientation calls each makes,
 *  measured over the same scatter, so the O(n·h) vs O(n log n) trade is shown and not recited. Math is done
 *  in data coordinates with y up; only the draw step flips y so up reads up. */
(() => {
  'use strict';

  const METHOD = { jarvis: 'Gift-wrapping', scan: 'Sorted scan' };
  const SHAPE = { disk: 'disk', ring: 'ring', square: 'square' };

  const S = {
    method: 'jarvis',
    n: 60,
    shape: 'disk',
    seed: 1,
    fi: 0,          // current frame index into the build trace
    playing: false,
    lastT: 0,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'hull-wrap';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ method: S.method, n: S.n, shape: S.shape })); } catch (_) {} };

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

  // ---- the one primitive ----
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };

  // ---- the scatter ----
  function makePoints(n, shape, seed) {
    const rand = mulberry32(seed);
    const P = [];
    if (shape === 'ring') {
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const r = 0.9 + 0.1 * rand();     // a thin annulus — nearly every point reaches the hull
        P.push({ x: 0.5 + 0.42 * r * Math.cos(a), y: 0.5 + 0.42 * r * Math.sin(a) });
      }
    } else if (shape === 'square') {
      for (let i = 0; i < n; i++) P.push({ x: 0.08 + 0.84 * rand(), y: 0.08 + 0.84 * rand() });
    } else {
      for (let i = 0; i < n; i++) {        // uniform in a disk by rejection — only a few reach the hull
        let x, y;
        do { x = 2 * rand() - 1; y = 2 * rand() - 1; } while (x * x + y * y > 1);
        P.push({ x: 0.5 + 0.42 * x, y: 0.5 + 0.42 * y });
      }
    }
    return P;
  }

  // ---- gift-wrapping, traced one hull vertex at a time, counting orientation calls ----
  function jarvis(P) {
    const n = P.length, frames = [];
    let tests = 0;
    if (n < 3) { frames.push({ hull: P.map((_, i) => i), closed: true, tests }); return { hull: P.map((_, i) => i), frames, tests }; }
    let start = 0;
    for (let i = 1; i < n; i++) if (P[i].x < P[start].x || (P[i].x === P[start].x && P[i].y < P[start].y)) start = i;
    const hull = [];
    let p = start, guard = 0;
    do {
      hull.push(p);
      let q = (p + 1) % n;
      for (let i = 0; i < n; i++) {
        if (i === p) continue;
        tests++;
        const c = cross(P[p], P[q], P[i]);
        if (c < 0 || (c === 0 && d2(P[p], P[i]) > d2(P[p], P[q]))) q = i;   // i is more clockwise ⇒ a better next vertex
      }
      frames.push({ hull: hull.slice(), pivot: p, cand: q, tests, note: 'swung to vertex ' + hull.length });
      p = q;
    } while (p !== start && ++guard <= n);
    frames.push({ hull: hull.slice(), closed: true, tests, note: 'ring closed' });
    return { hull: hull.slice(), frames, tests };
  }

  // ---- Andrew's monotone chain, traced push by push and pop by pop ----
  function scan(P) {
    const n = P.length, frames = [];
    let tests = 0;
    if (n < 3) { const idx = P.map((_, i) => i); frames.push({ lower: idx.slice(), upper: [], closed: true, tests }); return { hull: idx, frames, tests }; }
    const order = P.map((_, i) => i).sort((i, j) => (P[i].x - P[j].x) || (P[i].y - P[j].y));
    const build = (seq, chain, label) => {
      for (const idx of seq) {
        while (chain.length >= 2) {
          tests++;
          const c = cross(P[chain[chain.length - 2]], P[chain[chain.length - 1]], P[idx]);
          if (c <= 0) {                    // non-left turn ⇒ the middle vertex is not convex: pop it
            const popped = chain.pop();
            frames.push({ chain: label, lower: lowerSnap(chain, label), upper: upperSnap(chain, label), probe: [chain[chain.length - 1], popped, idx], turn: 'right', cand: idx, tests, note: 'right turn — pop' });
          } else break;
        }
        chain.push(idx);
        frames.push({ chain: label, lower: lowerSnap(chain, label), upper: upperSnap(chain, label), probe: chain.length >= 3 ? [chain[chain.length - 3], chain[chain.length - 2], idx] : null, turn: 'left', cand: idx, tests, note: 'left turn — push' });
      }
    };
    // snapshots so each frame can show both chains as they stand
    const lowerRef = [], upperRef = [];
    function lowerSnap(chain, label) { if (label === 'lower') { lowerRef.length = 0; lowerRef.push(...chain); } return lowerRef.slice(); }
    function upperSnap(chain, label) { if (label === 'upper') { upperRef.length = 0; upperRef.push(...chain); } return upperRef.slice(); }

    const lower = [];
    build(order, lower, 'lower');
    const upper = [];
    build(order.slice().reverse(), upper, 'upper');
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    frames.push({ lower: lower.slice(), upper: upper.slice(), closed: true, tests, note: 'chains joined' });
    return { hull, frames, tests };
  }

  // ---- build state ----
  let P = [], build = null, other = 0;
  function rebuild() {
    P = makePoints(S.n, S.shape, S.seed);
    build = (S.method === 'jarvis' ? jarvis(P) : scan(P));
    const alt = (S.method === 'jarvis' ? scan(P) : jarvis(P));
    other = alt.tests;
    S.fi = 0;
  }
  rebuild();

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
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }
  function frame(w) {
    const pad = Math.max(18, w * 0.06);
    const s = w - 2 * pad;
    return { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s };   // flip y so data-up reads up
  }

  function polyline(ctx, F, idxs, close) {
    if (!idxs || !idxs.length) return;
    ctx.beginPath();
    for (let i = 0; i < idxs.length; i++) {
      const p = P[idxs[i]];
      const X = F.X(p.x), Y = F.Y(p.y);
      i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
    }
    if (close) ctx.closePath();
    ctx.stroke();
  }

  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const fr = build.frames[Math.min(S.fi, build.frames.length - 1)] || {};
    const dot = Math.max(2, Math.min(4.2, 60 / Math.sqrt(S.n) ));

    // all the points, faint
    ctx.fillStyle = withA(C.ink, 0.5);
    for (const p of P) { ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, Math.PI * 2); ctx.fill(); }

    // the hull so far
    ctx.lineWidth = 2; ctx.lineJoin = 'round';
    if (S.method === 'jarvis') {
      ctx.strokeStyle = C.curve;
      polyline(ctx, F, fr.hull, !!fr.closed);
      if (!fr.closed && fr.hull && fr.cand != null) {           // the edge being swung out, amber
        const a = P[fr.pivot], b = P[fr.cand];
        ctx.strokeStyle = C.drift; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(F.X(a.x), F.Y(a.y)); ctx.lineTo(F.X(b.x), F.Y(b.y)); ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      ctx.strokeStyle = C.curve; polyline(ctx, F, fr.lower, false);
      ctx.strokeStyle = withA(C.curve, fr.closed ? 1 : 0.85); polyline(ctx, F, fr.upper, false);
      if (fr.closed) { const H = build.hull; ctx.strokeStyle = C.curve; polyline(ctx, F, H, true); }
      if (fr.probe) {                                            // the three points of the turn under test
        const [a, b, c] = fr.probe.map((i) => P[i]);
        ctx.strokeStyle = fr.turn === 'right' ? C.dead : C.keep;
        ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(F.X(a.x), F.Y(a.y)); ctx.lineTo(F.X(b.x), F.Y(b.y)); ctx.lineTo(F.X(c.x), F.Y(c.y)); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = fr.turn === 'right' ? C.dead : C.keep;
        ctx.beginPath(); ctx.arc(F.X(b.x), F.Y(b.y), dot * 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }

    // hull vertices, ringed
    const H = fr.closed ? build.hull : (S.method === 'jarvis' ? fr.hull : (fr.lower || []).concat(fr.upper || []));
    ctx.lineWidth = 2;
    for (const i of (H || [])) {
      const p = P[i];
      ctx.fillStyle = C.field; ctx.strokeStyle = C.curve;
      ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // the point under the hand
    if (!fr.closed && fr.cand != null) {
      const p = P[fr.cand];
      ctx.fillStyle = C.pin;
      ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot * 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.stroke();
    }

    updateReading(fr);
    setVerdict(fr);
  }

  function updateReading(fr) {
    $('r-method').textContent = METHOD[S.method];
    $('r-n').textContent = S.n.toLocaleString();
    $('r-h').textContent = build.hull.length.toLocaleString();
    const done = !!fr.closed;
    $('r-tests').textContent = (fr.tests != null ? fr.tests : build.tests).toLocaleString() + (done ? '' : ' …');
    const mine = build.tests, vs = other;
    const cheaper = mine < vs;
    const vsEl = $('r-vs');
    vsEl.textContent = (mine === vs) ? 'tied at ' + mine : (cheaper ? '−' + (vs - mine) : '+' + (mine - vs)) + ' vs ' + vs;
    vsEl.classList.toggle('ok', cheaper);
    vsEl.classList.toggle('bad', !cheaper && mine !== vs);

    const pct = Math.round(100 * Math.min(S.fi, build.frames.length - 1) / Math.max(1, build.frames.length - 1));
    $('build-bar').style.width = pct + '%';
    $('build-val').textContent = (fr.tests != null ? fr.tests : 0).toLocaleString();
  }

  function setVerdict(fr) {
    const v = $('verdict');
    v.classList.remove('v-good', 'v-hull', 'v-work', 'v-bad', 'v-rest');
    if (!fr.closed) {
      if (fr.turn === 'right') { v.classList.add('v-bad'); $('verdict-text').textContent = 'Right turn — the middle vertex is not convex, pop it'; }
      else if (fr.turn === 'left') { v.classList.add('v-good'); $('verdict-text').textContent = 'Left turn — the vertex is convex, keep it'; }
      else { v.classList.add('v-work'); $('verdict-text').textContent = 'Wrapping — ' + (fr.note || 'swinging to the next vertex'); }
    } else {
      v.classList.add('v-hull');
      $('verdict-text').textContent = 'Hull closed — ' + build.hull.length + ' vertices on the shell';
    }
    $('verdict-sub').textContent = S.n + ' pts';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n;
    cEl.value = S.n; fillSlider(cEl, S.n);
    $('shape-v').textContent = SHAPE[S.shape];
    document.querySelectorAll('#method-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.method ? 'true' : 'false'));
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
  }

  function restart(animate) {
    rebuild();
    if (animate && !RM.matches) { S.fi = 0; S.playing = true; S.lastT = 0; }
    else { S.fi = build.frames.length - 1; S.playing = false; }
    needDraw = true;
  }

  document.querySelectorAll('#method-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.method === b.dataset.m) return; S.method = b.dataset.m; syncLabels(); save(); restart(true); announce(); });
  });
  document.querySelectorAll('#shape-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); save(); restart(true); announce(); });
  });
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); save(); restart(false); });
  cEl.addEventListener('change', () => { restart(true); announce(); });
  $('play-btn').addEventListener('click', () => restart(true));
  $('step-btn').addEventListener('click', () => { S.playing = false; S.fi = Math.min(S.fi + 1, build.frames.length - 1); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); if (live) live.textContent = 'Reseeded — a fresh ' + S.n + '-point ' + SHAPE[S.shape] + ' scatter.'; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 8); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 8); syncLabels(); save(); restart(true); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); restart(true); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#method-seg button[data-m=jarvis]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#method-seg button[data-m=scan]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) { S.playing = false; S.fi = build.frames.length - 1; } needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    live.textContent = METHOD[S.method] + ' on ' + S.n + ' points from a ' + SHAPE[S.shape] + ': hull of ' +
      build.hull.length + ' vertices, built with ' + build.tests + ' turn tests — ' +
      (build.tests < other ? 'fewer than' : build.tests > other ? 'more than' : 'the same as') +
      ' the ' + (S.method === 'jarvis' ? 'sorted scan' : 'gift-wrap') + '’s ' + other + '.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT); S.lastT = t;
      const per = Math.max(45, 900 / build.frames.length);     // pace the whole build over ~0.9s, floored
      S.acc = (S.acc || 0) + dt;
      while (S.acc >= per && S.fi < build.frames.length - 1) { S.fi++; S.acc -= per; }
      if (S.fi >= build.frames.length - 1) { S.playing = false; S.acc = 0; S.lastT = 0; announce(); }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const st = load();
  if (st.method === 'jarvis' || st.method === 'scan') S.method = st.method;
  if (st.shape === 'disk' || st.shape === 'ring' || st.shape === 'square') S.shape = st.shape;
  if (typeof st.n === 'number' && st.n >= 8 && st.n <= 240) S.n = Math.round(st.n);
  rebuild();
  S.fi = build.frames.length - 1;    // open on the finished hull; Run/Step replays the build
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
