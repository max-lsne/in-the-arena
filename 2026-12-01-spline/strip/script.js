/* Strip — a draughtsman's spline, relaxed honestly into its rest shape.
 *
 * The lath is a chain of N+1 nodes at uniform x in [0,1], carrying a height y[i]. Some nodes are PINNED,
 * each under a duck, at a fixed height; the rest are FREE. A thin elastic strip holds bending energy
 *
 *        E = Σ_k ( y[k-1] − 2 y[k] + y[k+1] )²        (the discrete second difference, squared and summed)
 *
 * and, let go, settles into the shape through the ducks that makes E least. We find that shape the way the
 * strip does — not from a formula, but by nudging each free node downhill in E. Minimising E over one free
 * node y_i (holding its neighbours) sets dE/dy_i = 0. Only the triples s_k centred at k ∈ {i−1, i, i+1}
 * contain y_i; writing s_k = c_k y_i + r_k with c_k the coefficient of y_i (−2 at k=i, +1 at the sides),
 *
 *        y_i  =  −( Σ c_k r_k ) / ( Σ c_k² )
 *
 * swept Gauss–Seidel over the free nodes. Triples that fall off the ends are simply dropped, which is
 * exactly the NATURAL free-end condition (zero curvature past the outermost ducks). The fixed point of the
 * sweep, as the nodes grow fine, is the natural cubic spline through the ducks — drawn here as a dashed
 * check. Two ducks and E's floor is zero: a straight line. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const OMEGA = 1.9;       // over-relaxation factor — SOR, to drag the slow biharmonic modes down faster
  const SETTLE = 4e-5;     // max |Δy| in a sweep below which the strip is called at rest

  const S = {
    nodes: 70,             // total intervals; node count = nodes+1
    ducks: 5,              // number of pinned weights
    sweeps: 24,            // relaxation passes per frame
    showCubic: false,
    duck: [],              // [{t, y}] pinned points, t in (0,1)
    y: null,               // Float64Array of node heights
    residual: 1,           // max |Δy| in the last sweep — how far from rest
    energy: 0,
    dragDuck: -1,          // index of duck being dragged, or -1
    pluck: -1,             // free node held by a pluck drag, or -1
    pluckY: 0,
    settled: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'spline-strip';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ nodes: S.nodes, ducks: S.ducks, sweeps: S.sweeps, showCubic: S.showCubic, duck: S.duck })); } catch (_) {} };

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

  // ---- world → canvas frame; x in [0,1], y in [-1,1] ----
  function frame(w, h) {
    const padX = 34, padY = 40;
    const sx = (w - 2 * padX), x0 = padX;
    const sy = (h - 2 * padY) / 2, cy = h / 2;
    return {
      X: (x) => x0 + x * sx,
      Y: (y) => cy - y * sy,
      invX: (px) => (px - x0) / sx,
      invY: (py) => (cy - py) / sy,
    };
  }

  // ---- build a fresh lath for the current duck set ----
  const nodeOf = (t) => Math.max(0, Math.min(S.nodes, Math.round(t * S.nodes)));
  function orderDucks() { S.duck.sort((a, b) => a.t - b.t); }
  function scatterDucks(n) {
    const d = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const tt = Math.min(0.96, Math.max(0.04, t * 0.92 + 0.04));
      const y = (Math.random() * 2 - 1) * 0.72;
      d.push({ t: tt, y });
    }
    return d;
  }
  function rebuild(keepY) {
    const N = S.nodes;
    const ny = new Float64Array(N + 1);
    // initialise free nodes by linear interpolation between ducks, pins exact
    orderDucks();
    const dn = S.duck.map((d) => ({ i: nodeOf(d.t), y: d.y })).sort((a, b) => a.i - b.i);
    for (let i = 0; i <= N; i++) {
      // find bracketing ducks
      let lo = null, hi = null;
      for (const p of dn) { if (p.i <= i) lo = p; if (p.i >= i && hi === null) hi = p; }
      if (lo && hi && hi.i !== lo.i) ny[i] = lo.y + (hi.y - lo.y) * (i - lo.i) / (hi.i - lo.i);
      else if (lo) ny[i] = lo.y; else if (hi) ny[i] = hi.y; else ny[i] = 0;
    }
    if (keepY && S.y && S.y.length === N + 1) { for (let i = 0; i <= N; i++) ny[i] = S.y[i]; }
    S.y = ny;
    pinAll();
    S.settled = false; S.residual = 1;
  }
  function pinAll() {
    for (const d of S.duck) S.y[nodeOf(d.t)] = d.y;
    if (S.pluck >= 0) S.y[S.pluck] = S.pluckY;
  }
  function isPinned() {
    const N = S.nodes, p = new Uint8Array(N + 1);
    for (const d of S.duck) p[nodeOf(d.t)] = 1;
    if (S.pluck >= 0) p[S.pluck] = 1;
    return p;
  }

  // ---- one Gauss–Seidel sweep; returns max |Δy| ----
  function sweep() {
    const N = S.nodes, y = S.y, pinned = isPinned();
    let maxd = 0;
    for (let i = 0; i <= N; i++) {
      if (pinned[i]) continue;
      let a = 0, b = 0;
      for (let k = i - 1; k <= i + 1; k++) {
        if (k < 1 || k > N - 1) continue;         // drop triples off the end → natural free end
        const c = (k - 1 === i) ? 1 : (k === i) ? -2 : 1;
        const sk = y[k - 1] - 2 * y[k] + y[k + 1];
        const r = sk - c * y[i];                   // the rest of the triple, without y_i
        a += c * c; b += c * r;
      }
      if (a > 0) {
        const gs = -b / a;                         // the plain Gauss–Seidel minimiser for this node
        const nv = y[i] + OMEGA * (gs - y[i]);     // over-relaxed step past it, same fixed point
        const d = Math.abs(nv - y[i]); if (d > maxd) maxd = d;
        y[i] = nv;
      }
    }
    return maxd;
  }
  function energy() {
    const N = S.nodes, y = S.y; let e = 0;
    for (let k = 1; k <= N - 1; k++) { const s = y[k - 1] - 2 * y[k] + y[k + 1]; e += s * s; }
    // scale by node density so the number is comparable across node counts (≈ ∫ y''² up to a constant)
    return e * Math.pow(N, 3) * 1e-6;
  }

  // ---- the natural cubic spline through the ducks, for the dashed check ----
  function naturalCubic() {
    orderDucks();
    const xs = S.duck.map((d) => d.t), ys = S.duck.map((d) => d.y), n = xs.length;
    if (n < 2) return null;
    const h = []; for (let i = 0; i < n - 1; i++) h[i] = xs[i + 1] - xs[i];
    const M = new Array(n).fill(0);
    if (n >= 3) {
      const a = [], b = [], c = [], d = [];
      for (let i = 1; i < n - 1; i++) {
        a.push(h[i - 1]); b.push(2 * (h[i - 1] + h[i])); c.push(h[i]);
        d.push(6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]));
      }
      const m = n - 2, cp = new Array(m), dp = new Array(m);
      cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
      for (let i = 1; i < m; i++) { const den = b[i] - a[i] * cp[i - 1]; cp[i] = c[i] / den; dp[i] = (d[i] - a[i] * dp[i - 1]) / den; }
      const x = new Array(m); x[m - 1] = dp[m - 1];
      for (let i = m - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
      for (let i = 1; i < n - 1; i++) M[i] = x[i - 1];
    }
    return (t) => {
      let i = 0; while (i < n - 2 && t > xs[i + 1]) i++;
      const hh = h[i], A = (xs[i + 1] - t) / hh, B = (t - xs[i]) / hh;
      return A * ys[i] + B * ys[i + 1] + ((A * A * A - A) * M[i] + (B * B * B - B) * M[i + 1]) * hh * hh / 6;
    };
  }

  // ---- naming / verdict ----
  function kind() {
    if (S.ducks <= 2) return { name: 'A straight line', note: 'two ducks — no bend is the least bend', cls: 'line' };
    if (S.settled) return { name: 'Settled — the natural cubic', note: 'curvature matched across every duck, straight past the outer two', cls: 'smooth' };
    return { name: 'Relaxing', note: 'the bend travelling out of the strip', cls: 'open' };
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), N = S.nodes, y = S.y;

    // baseline
    ctx.strokeStyle = withA(C.inkFaint, 0.5); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(F.X(0), F.Y(0)); ctx.lineTo(F.X(1), F.Y(0)); ctx.stroke(); ctx.setLineDash([]);

    // the natural-cubic check, dashed teal, beneath the lath
    if (S.showCubic) {
      const f = naturalCubic();
      if (f) {
        ctx.strokeStyle = withA(C.curve2, 0.75); ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let j = 0; j <= 300; j++) { const t = j / 300; const Y = F.Y(f(t)); const X = F.X(t); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }

    // the lath: slate where it is free (thin), teal body laid over it for the settled curve
    ctx.strokeStyle = withA(C.lath, 0.9); ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { const X = F.X(i / N), Y = F.Y(y[i]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();

    // a teal wash over the strip to read it as the spline once calm
    const calm = Math.max(0, Math.min(1, 1 - S.residual * 40));
    if (calm > 0.02) {
      ctx.strokeStyle = withA(C.curve, 0.55 * calm); ctx.lineWidth = 3.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= N; i++) { const X = F.X(i / N), Y = F.Y(y[i]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
    }

    // the natural free ends: past the outermost ducks the lath is unbent, running out straight
    drawFreeEnds(ctx, F);

    // the ducks
    for (let di = 0; di < S.duck.length; di++) {
      const d = S.duck[di], X = F.X(d.t), Y = F.Y(d.y);
      ctx.fillStyle = (di === S.dragDuck) ? C.pin2 : C.pin;
      ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.stroke();
      // the little weight body under the duck
      ctx.fillStyle = withA(C.pin, 0.28);
      ctx.beginPath(); ctx.moveTo(X - 5, Y); ctx.lineTo(X + 5, Y); ctx.lineTo(X, Y + 11); ctx.closePath(); ctx.fill();
    }
    setVerdict();
  }

  // past the first and last ducks the strip is free — it relaxes to zero curvature and runs out dead
  // straight. Mark that: a green guide along each run-out (it lies on the already-straight lath) and an
  // open ring on the two ducks that bound it, so the "natural" end condition can be seen, not just stated.
  function drawFreeEnds(ctx, F) {
    if (!(S.ducks > 2 && S.settled)) return;
    const N = S.nodes, y = S.y;
    const sorted = [...S.duck].sort((a, b) => a.t - b.t);
    const lo = nodeOf(sorted[0].t), hi = nodeOf(sorted[sorted.length - 1].t);
    ctx.strokeStyle = withA(C.keep, 0.85); ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
    for (const [i0, i1] of [[0, lo], [hi, N]]) {
      if (i1 - i0 < 1) continue;
      ctx.beginPath(); ctx.moveTo(F.X(i0 / N), F.Y(y[i0])); ctx.lineTo(F.X(i1 / N), F.Y(y[i1])); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = C.keep; ctx.lineWidth = 1.8;
    for (const d of [sorted[0], sorted[sorted.length - 1]]) { ctx.beginPath(); ctx.arc(F.X(d.t), F.Y(d.y), 9, 0, TAU); ctx.stroke(); }
  }

  // ---- relaxation loop ----
  function relaxTick() {
    pinAll();
    let res = S.residual;
    if (RM.matches) {                                       // reduced-motion: settle in one frame, no animation
      for (let p = 0; p < 4000 && res >= SETTLE; p++) res = sweep();
    } else {
      for (let p = 0; p < S.sweeps; p++) res = sweep();
    }
    S.residual = res; S.energy = energy();
    S.settled = res < SETTLE && S.ducks > 2;
    updateReading();
  }

  let needDraw = true;
  function tick() {
    if (!S.settled) { relaxTick(); needDraw = true; }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- readings ----
  function updateReading() {
    const N = S.nodes;
    $('r-ducks').textContent = S.ducks + ' pinned';
    $('r-free').textContent = (N + 1 - S.ducks) + (S.settled ? ' at rest' : ' relaxing');
    $('r-energy').textContent = S.energy.toFixed(3) + (S.settled ? '' : ' ↓');
    $('r-shape').textContent = S.ducks <= 2 ? 'straight line' : 'natural cubic';
    // energy meter: how far from rest, by the last residual
    const frac = Math.max(0, Math.min(1, S.residual * 200));
    $('e-bar').style.width = (S.settled ? 0 : Math.max(3, frac * 100)) + '%';
    $('e-val').textContent = S.settled ? 'at rest · E = ' + S.energy.toFixed(3) : 'E = ' + S.energy.toFixed(3);
  }
  function setVerdict() {
    const vEl = $('verdict'), k = kind();
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add('v-' + k.cls);
    $('verdict-text').textContent = k.name;
    $('verdict-sub').textContent = S.dragDuck >= 0 ? 'by hand' : (S.pluck >= 0 ? 'plucked' : (S.settled ? 'rest' : 'settling'));
  }

  // ---- controls ----
  const ducksEl = $('ducks'), stiffEl = $('stiff'), nodesEl = $('nodes');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  const stiffWord = (v) => v <= 8 ? 'slow' : v >= 46 ? 'snap' : v >= 34 ? 'brisk' : 'normal';
  function syncLabels() {
    $('ducks-v').textContent = S.ducks;
    $('stiff-v').textContent = stiffWord(S.sweeps);
    $('nodes-v').textContent = S.nodes + 1;
    ducksEl.value = S.ducks; stiffEl.value = S.sweeps; nodesEl.value = S.nodes;
    fillSlider(ducksEl, S.ducks, 2, 8); fillSlider(stiffEl, S.sweeps, 2, 60); fillSlider(nodesEl, S.nodes, 40, 100);
    $('cubic-btn').setAttribute('aria-pressed', S.showCubic ? 'true' : 'false');
  }

  ducksEl.addEventListener('input', () => {
    const n = +ducksEl.value;
    if (n > S.duck.length) { while (S.duck.length < n) { const t = Math.random() * 0.88 + 0.06; S.duck.push({ t, y: (Math.random() * 2 - 1) * 0.7 }); } }
    else { S.duck.length = n; }
    S.ducks = n; orderDucks(); syncLabels(); rebuild(false); save(); announce();
  });
  stiffEl.addEventListener('input', () => { S.sweeps = +stiffEl.value; syncLabels(); save(); });
  nodesEl.addEventListener('input', () => { S.nodes = +nodesEl.value; syncLabels(); rebuild(false); save(); });
  $('disturb-btn').addEventListener('click', disturb);
  $('scatter-btn').addEventListener('click', () => { S.duck = scatterDucks(S.ducks); rebuild(false); save(); announce(); });
  $('cubic-btn').addEventListener('click', () => { S.showCubic = !S.showCubic; syncLabels(); save(); needDraw = true; });

  function disturb() {
    const N = S.nodes, pinned = isPinned();
    for (let i = 0; i <= N; i++) if (!pinned[i]) S.y[i] += (Math.random() * 2 - 1) * 0.6;
    S.settled = false; S.residual = 1;
    if (live) live.textContent = 'The strip is knocked out of shape and let go; watch the bend travel out as it settles back to the same smooth curve.';
  }

  // ---- pointer: drag a duck, or pluck the strip ----
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W;
    const F = frame(BASE_W, BASE_H);
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { t: F.invX(px), y: F.invY(py), px, py };
  }
  function nearestDuck(p) {
    const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9;
    for (let i = 0; i < S.duck.length; i++) {
      const dx = F.X(S.duck[i].t) - F.X(p.t), dy = F.Y(S.duck[i].y) - F.Y(p.y);
      const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; }
    }
    return bd < 22 * 22 ? best : -1;
  }
  function startDrag(e) {
    const p = pos(e); const di = nearestDuck(p);
    if (di >= 0) { S.dragDuck = di; cv.style.cursor = 'grabbing'; }
    else { // pluck the nearest free node
      const i = Math.max(0, Math.min(S.nodes, Math.round(p.t * S.nodes)));
      const pinned = isPinned(); if (!pinned[i]) { S.pluck = i; S.pluckY = p.y; }
    }
    S.settled = false; e.preventDefault();
  }
  function moveDrag(e) {
    if (S.dragDuck < 0 && S.pluck < 0) return;
    const p = pos(e);
    if (S.dragDuck >= 0) {
      const d = S.duck[S.dragDuck];
      d.y = Math.max(-0.95, Math.min(0.95, p.y));
      d.t = Math.max(0.02, Math.min(0.98, p.t));
      S.settled = false; save();
    } else if (S.pluck >= 0) {
      S.pluckY = Math.max(-0.98, Math.min(0.98, p.y));
      S.pluck = Math.max(0, Math.min(S.nodes, Math.round(p.t * S.nodes)));
      S.settled = false;
    }
    e.preventDefault();
  }
  function endDrag() {
    if (S.dragDuck >= 0) { S.dragDuck = -1; cv.style.cursor = 'grab'; announce(); }
    if (S.pluck >= 0) { S.pluck = -1; S.settled = false; S.residual = 1; }
  }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); disturb(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (S.ducks < 8) { ducksEl.value = S.ducks + 1; ducksEl.dispatchEvent(new Event('input')); } }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); if (S.ducks > 2) { ducksEl.value = S.ducks - 1; ducksEl.dispatchEvent(new Event('input')); } }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
    else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); $('cubic-btn').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { S.settled = false; needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const k = kind();
    live.textContent = 'A lath pinned at ' + S.ducks + ' ducks. ' +
      (S.ducks <= 2 ? 'With two ducks the least-bending curve through them is a straight line.'
                    : 'It relaxes to the natural cubic spline through the ducks — the smoothest curve reaching all of them, straight in curvature past the outermost two.');
  }

  // ---- opening state ----
  const stored = load();
  if (typeof stored.nodes === 'number') S.nodes = Math.max(40, Math.min(100, Math.round(stored.nodes / 10) * 10));
  if (typeof stored.sweeps === 'number') S.sweeps = Math.max(2, Math.min(60, stored.sweeps));
  if (typeof stored.showCubic === 'boolean') S.showCubic = stored.showCubic;
  if (Array.isArray(stored.duck) && stored.duck.length >= 2) { S.duck = stored.duck.map((d) => ({ t: +d.t, y: +d.y })); S.ducks = S.duck.length; }
  else S.duck = scatterDucks(S.ducks);
  syncLabels(); rebuild(false); announce(); draw();
  requestAnimationFrame(tick);
})();
