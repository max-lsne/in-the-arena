/* Corner — the Bézier curve built by de Casteljau's algorithm, drawn as the corner-cutting it is.
 *
 * Control points P0..Pn live in a unit square. At parameter t, one ROUND of cutting replaces each leg
 * P_i—P_{i+1} by the point a fraction t along it,
 *
 *        Q_i = (1 − t)·P_i + t·P_{i+1},
 *
 * giving a polygon with one fewer corner. Repeat n rounds and a single point is left — that is B(t), a
 * point on the degree-n Bézier. Collapsed algebraically it is the Bernstein form
 *
 *        B(t) = Σ_{i=0..n} C(n,i) t^i (1−t)^{n−i} P_i,
 *
 * but nothing here evaluates that polynomial: the point is found only by the repeated average, the whole
 * pyramid of intermediate points redrawn each frame. The last round leaves one leg; the curve runs along
 * it, so that leg is the tangent at B(t). Two points is one leg, no corner, and the Bézier is the straight
 * line. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    pts: [],            // control points, {u,v} in [0,1]^2
    t: 0.5,
    steps: true,        // show the de Casteljau scaffold
    speed: 4,
    playing: false,
    dir: 1,
    drag: -1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'loft-corner';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ pts: S.pts, t: S.t, steps: S.steps, speed: S.speed })); } catch (_) {} };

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

  // unit square → canvas, v up
  function frame(w, h) {
    const padX = 40, padY = 40;
    const sx = w - 2 * padX, sy = h - 2 * padY;
    return {
      X: (u) => padX + u * sx,
      Y: (v) => padY + (1 - v) * sy,
      invX: (px) => (px - padX) / sx,
      invY: (py) => 1 - (py - padY) / sy,
    };
  }

  // ---- de Casteljau: return all levels of the pyramid at t ----
  function deCasteljau(P, t) {
    const levels = [P.map((p) => ({ u: p.u, v: p.v }))];
    let cur = levels[0];
    while (cur.length > 1) {
      const next = [];
      for (let i = 0; i < cur.length - 1; i++) {
        next.push({ u: cur[i].u + (cur[i + 1].u - cur[i].u) * t, v: cur[i].v + (cur[i + 1].v - cur[i].v) * t });
      }
      levels.push(next); cur = next;
    }
    return levels;
  }
  const bez = (P, t) => { const L = deCasteljau(P, t); return L[L.length - 1][0]; };

  // ---- naming ----
  const DEG = ['point', 'line', 'quadratic', 'cubic', 'quartic', 'quintic'];
  function kind() {
    const n = S.pts.length - 1;
    if (n <= 1) return { name: 'A straight line', sub: '2 points', cls: 'line' };
    const nm = DEG[n] || ('degree ' + n);
    return { name: nm.charAt(0).toUpperCase() + nm.slice(1) + ' Bézier', sub: S.pts.length + ' points', cls: 'named' };
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), P = S.pts, n = P.length - 1;

    // the full Bézier, teal
    ctx.strokeStyle = C.curve; ctx.lineWidth = 2.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= 240; j++) { const b = bez(P, j / 240); const X = F.X(b.u), Y = F.Y(b.v); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();

    // the control polygon, slate
    ctx.strokeStyle = withA(C.lath, 0.8); ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const X = F.X(P[i].u), Y = F.Y(P[i].v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke(); ctx.setLineDash([]);

    // the de Casteljau scaffold at t
    const L = deCasteljau(P, S.t);
    if (S.steps && n >= 1) {
      for (let k = 1; k < L.length; k++) {
        const lev = L[k], last = (k === L.length - 1);         // last is the apex alone
        const tangent = (k === L.length - 1 - 0) ? false : false;
        if (lev.length >= 2) {
          // the leg(s) of this round; the final 2-point round is the tangent, drawn bright
          const isTangent = (lev.length === 2);
          ctx.strokeStyle = isTangent ? C.curve2 : withA(C.lath2, 0.35 + 0.35 * (k / L.length));
          ctx.lineWidth = isTangent ? 2.2 : 1.3;
          ctx.beginPath();
          for (let i = 0; i < lev.length; i++) { const X = F.X(lev[i].u), Y = F.Y(lev[i].v); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
          ctx.stroke();
        }
        // dots at the intermediate points
        for (let i = 0; i < lev.length; i++) {
          if (last) continue;
          const X = F.X(lev[i].u), Y = F.Y(lev[i].v);
          ctx.fillStyle = withA(C.pin2, 0.55);
          ctx.beginPath(); ctx.arc(X, Y, 3, 0, TAU); ctx.fill();
        }
      }
    }

    // the control points, terracotta, labelled
    for (let i = 0; i <= n; i++) {
      const X = F.X(P[i].u), Y = F.Y(P[i].v), on = (i === S.drag);
      ctx.fillStyle = on ? C.pin2 : C.pin;
      ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, TAU); ctx.stroke();
      ctx.fillStyle = C.inkFaint; ctx.font = '600 11px ' + "'JetBrains Mono', monospace"; ctx.textAlign = 'center';
      ctx.fillText('P' + i, X, Y - 12);
    }

    // the moving point B(t)
    const b = L[L.length - 1][0], BX = F.X(b.u), BY = F.Y(b.v);

    // the tangent handed over for free: extend the final leg a little past B(t) as a small arrow, so the
    // direction the curve leaves in — the derivative, never computed — can be seen, not just stated.
    if (S.steps && n >= 1) {
      const q = L[L.length - 2], Q0 = { x: F.X(q[0].u), y: F.Y(q[0].v) }, Q1 = { x: F.X(q[1].u), y: F.Y(q[1].v) };
      let dx = Q1.x - Q0.x, dy = Q1.y - Q0.y; const dl = Math.hypot(dx, dy);
      if (dl > 1e-3) {
        dx /= dl; dy /= dl; const len = 30, ex = BX + dx * len, ey = BY + dy * len, a = 5;
        ctx.strokeStyle = withA(C.curve2, 0.85); ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(BX, BY); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - dx * a - dy * a, ey - dy * a + dx * a);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - dx * a + dy * a, ey - dy * a - dx * a); ctx.stroke();
      }
    }

    ctx.fillStyle = C.curve; ctx.beginPath(); ctx.arc(BX, BY, 6, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(BX, BY, 6, 0, TAU); ctx.stroke();

    setVerdict();
  }

  // ---- readings / verdict ----
  function updateReading() {
    const n = S.pts.length - 1, b = bez(S.pts, S.t);
    const nm = (n >= 1 && n <= 5) ? DEG[n] : ('degree ' + n);
    $('r-deg').textContent = n + ' · ' + (n <= 1 ? 'line' : nm);
    $('r-rounds').textContent = n;
    $('r-pt').textContent = '(' + b.u.toFixed(2) + ', ' + b.v.toFixed(2) + ')';
    $('r-ends').textContent = 'on P₀ and P' + (n <= 9 ? '₀₁₂₃₄₅₆₇₈₉'[n] : n);
    const frac = S.t;
    $('t-bar').style.width = (frac * 100).toFixed(1) + '%';
    $('t-val').textContent = S.t.toFixed(2);
  }
  function setVerdict() {
    const vEl = $('verdict'), k = kind();
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add('v-' + k.cls);
    $('verdict-text').textContent = k.name;
    $('verdict-sub').textContent = S.drag >= 0 ? 'by hand' : (S.playing ? 'sweeping · t=' + S.t.toFixed(2) : k.sub);
  }

  // ---- controls ----
  const ptsEl = $('pts'), tEl = $('t'), speedEl = $('speed');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  const speedWord = (v) => v <= 2 ? 'slow' : v >= 8 ? 'fast' : v >= 6 ? 'brisk' : 'normal';
  function syncLabels() {
    $('pts-v').textContent = S.pts.length;
    $('t-v').textContent = S.t.toFixed(2);
    $('speed-v').textContent = speedWord(S.speed);
    ptsEl.value = S.pts.length; tEl.value = S.t; speedEl.value = S.speed;
    fillSlider(ptsEl, S.pts.length, 2, 6); fillSlider(tEl, S.t, 0, 1); fillSlider(speedEl, S.speed, 1, 10);
    $('steps-btn').setAttribute('aria-pressed', S.steps ? 'true' : 'false');
    $('steps-btn').textContent = S.steps ? 'Hide steps' : 'Show steps';
    $('play-btn').setAttribute('aria-pressed', S.playing ? 'true' : 'false');
    $('play-btn').textContent = S.playing ? 'Pause' : 'Play';
  }

  function scatter(n) {
    // a readable, non-crossing-ish spread across the square
    const d = [];
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : 0.1 + 0.8 * i / (n - 1);
      const v = 0.28 + Math.random() * 0.5 + (i % 2 ? 0.08 : -0.08);
      d.push({ u, v: Math.max(0.08, Math.min(0.92, v)) });
    }
    return d;
  }

  ptsEl.addEventListener('input', () => {
    const n = +ptsEl.value;
    if (n > S.pts.length) {
      while (S.pts.length < n) {
        const a = S.pts[S.pts.length - 1], b = S.pts[S.pts.length - 2] || a;
        S.pts.push({ u: Math.max(0.05, Math.min(0.95, a.u + (a.u - b.u || 0.18))), v: Math.max(0.08, Math.min(0.92, a.v + (Math.random() * 0.4 - 0.2))) });
      }
    } else { S.pts.length = n; }
    syncLabels(); save(); updateReading(); needDraw = true; announce();
  });
  tEl.addEventListener('input', () => { S.t = +tEl.value; if (S.playing) stopPlay(); syncLabels(); updateReading(); needDraw = true; });
  speedEl.addEventListener('input', () => { S.speed = +speedEl.value; syncLabels(); save(); });
  $('play-btn').addEventListener('click', () => { S.playing ? stopPlay() : startPlay(); });
  $('steps-btn').addEventListener('click', () => { S.steps = !S.steps; syncLabels(); save(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.pts = scatter(S.pts.length); save(); updateReading(); needDraw = true; announce(); });

  function startPlay() {
    if (RM.matches) { if (live) live.textContent = 'Reduced motion is on, so the sweep is stepped by the arrow keys rather than played.'; return; }
    S.playing = true; S.dir = 1; syncLabels();
  }
  function stopPlay() { S.playing = false; syncLabels(); }

  // ---- pointer ----
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W;
    const F = frame(BASE_W, BASE_H);
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { u: F.invX(px), v: F.invY(py) };
  }
  function nearest(p) {
    const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9;
    for (let i = 0; i < S.pts.length; i++) {
      const dx = F.X(S.pts[i].u) - F.X(p.u), dy = F.Y(S.pts[i].v) - F.Y(p.v);
      const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; }
    }
    return bd < 22 * 22 ? best : -1;
  }
  function startDrag(e) { const p = pos(e); const i = nearest(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) {
    if (S.drag < 0) return;
    const p = pos(e);
    S.pts[S.drag].u = Math.max(0.03, Math.min(0.97, p.u));
    S.pts[S.drag].v = Math.max(0.05, Math.min(0.95, p.v));
    updateReading(); needDraw = true; e.preventDefault();
  }
  function endDrag() { if (S.drag >= 0) { S.drag = -1; cv.style.cursor = 'grab'; save(); announce(); needDraw = true; } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); S.t = Math.min(1, S.t + (e.shiftKey ? 0.1 : 0.02)); syncLabels(); updateReading(); needDraw = true; }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); S.t = Math.max(0, S.t - (e.shiftKey ? 0.1 : 0.02)); syncLabels(); updateReading(); needDraw = true; }
    else if (e.key === ' ') { e.preventDefault(); S.playing ? stopPlay() : startPlay(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (S.pts.length < 6) { ptsEl.value = S.pts.length + 1; ptsEl.dispatchEvent(new Event('input')); } }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); if (S.pts.length > 2) { ptsEl.value = S.pts.length - 1; ptsEl.dispatchEvent(new Event('input')); } }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); $('steps-btn').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) stopPlay(); needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const n = S.pts.length - 1;
    live.textContent = n <= 1
      ? 'Two control points: the Bézier is the straight line between them.'
      : 'A ' + (DEG[n] || ('degree-' + n)) + ' Bézier from ' + (n + 1) + ' control points, built by ' + n + ' rounds of corner-cutting. It starts on the first point and ends on the last, leaning toward the ' + (n - 1) + ' between.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() {
    if (S.playing && !RM.matches) {
      S.t += S.dir * (0.0012 + S.speed * 0.0016);
      if (S.t >= 1) { S.t = 1; S.dir = -1; }
      else if (S.t <= 0) { S.t = 0; S.dir = 1; }
      syncLabels(); updateReading(); needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.pts) && stored.pts.length >= 2 && stored.pts.length <= 6) S.pts = stored.pts.map((p) => ({ u: +p.u, v: +p.v }));
  else S.pts = scatter(4);
  if (typeof stored.t === 'number') S.t = Math.max(0, Math.min(1, stored.t));
  if (typeof stored.steps === 'boolean') S.steps = stored.steps;
  if (typeof stored.speed === 'number') S.speed = Math.max(1, Math.min(10, stored.speed));
  syncLabels(); updateReading(); announce(); draw();
  requestAnimationFrame(tick);
})();
