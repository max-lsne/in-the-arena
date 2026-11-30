/* Wheel — one roulette engine, every rolled curve drawn by honest rolling.
 *
 * A wheel of radius r rolls WITHOUT SLIPPING on a base, and a point carried rigidly with the wheel, a
 * distance d from its centre, traces a ROULETTE. The one rule is that equal arcs meet: the arc the wheel
 * turns equals the arc of base it covers. From that rule alone the carried point's path is fixed, and all
 * three families fall out of the same parametrisation — r is one world unit, R is the base circle's radius
 * in those units, d the carried distance.
 *
 *   LINE (base y = 0, wheel above it):           phase φ = turn angle
 *       x = r·φ − d·sin φ ,   y = r − d·cos φ
 *       d = r → common cycloid (cusp on the line); d < r curtate; d > r prolate (loops below).
 *
 *   OUTSIDE a circle radius R (epitrochoid):      centre angle ψ, wheel centre at R + r
 *       x = (R+r)·cos ψ − d·cos(((R+r)/r)·ψ)
 *       y = (R+r)·sin ψ − d·sin(((R+r)/r)·ψ)
 *       d = r → epicycloid; R = r cardioid (1 cusp); R = 2r nephroid (2 cusps); R/r cusps in general.
 *
 *   INSIDE a circle radius R (hypotrochoid):       wheel centre at R − r
 *       x = (R−r)·cos ψ + d·cos(((R−r)/r)·ψ)
 *       y = (R−r)·sin ψ − d·sin(((R−r)/r)·ψ)
 *       d = r → hypocycloid; R = 3r deltoid; R = 4r astroid; R = 2r the carried rim runs a straight line.
 *
 * Every point of the drawn curve, the wheel, the spoke and the contact mark is computed from these; the
 * curve is never read from a closed form of its own. Integer R closes the circle roulettes in one ψ turn. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const R_WHEEL = 1;                       // the wheel's radius — one world unit, fixed

  const S = {
    base: 'inside',                        // 'line' | 'outside' | 'inside'
    ratio: 4,                              // base circle radius in wheel-radii (R / r)
    arches: 3,                             // turns to roll along the line
    dist: 100,                             // hundredths of r — carried point distance d / r
    sweep: false, phase: 0,                // phase ∈ [0,1) along the curve's period
    trace: true,
    dragging: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'roulette-wheel';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ base: S.base, ratio: S.ratio, arches: S.arches, dist: S.dist, trace: S.trace })); } catch (_) {} };
  const stored = load();
  if (stored.base === 'line' || stored.base === 'outside' || stored.base === 'inside') S.base = stored.base;
  if (typeof stored.ratio === 'number') S.ratio = Math.max(1, Math.min(8, Math.round(stored.ratio)));
  if (typeof stored.arches === 'number') S.arches = Math.max(1, Math.min(5, Math.round(stored.arches)));
  if (typeof stored.dist === 'number') S.dist = Math.max(0, Math.min(165, Math.round(stored.dist)));
  if (typeof stored.trace === 'boolean') S.trace = stored.trace;
  if (S.base === 'inside' && S.ratio < 2) S.ratio = 2;          // a wheel must be smaller than the ring it rolls in

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      base: g('--brass'), base2: g('--brass-2'),
      wheel: g('--steel'), wheel2: g('--steel-2'),
      pen: g('--spring'), pen2: g('--spring-2'),
      keep: g('--keep'), drift: g('--drift'), dead: g('--dead'),
    };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', readColors);

  const cv = $('fig');
  const BASE_W = 520, BASE_H = 460;
  function fit(canvas, baseW, baseH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth || baseW;
    const h = w * baseH / baseW;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }
  const dVal = () => S.dist / 100 * R_WHEEL;                    // carried distance in world units

  // ---------- the roulette, from the rolling rule alone ----------
  // returns { P, centre, contact } at phase u ∈ [0,1] along the period
  function at(u) {
    const r = R_WHEEL, d = dVal();
    if (S.base === 'line') {
      const phi = u * TAU * S.arches;
      return {
        P: { x: r * phi - d * Math.sin(phi), y: r - d * Math.cos(phi) },
        centre: { x: r * phi, y: r },
        contact: { x: r * phi, y: 0 },
      };
    }
    const R = S.ratio * r, psi = u * TAU;
    if (S.base === 'outside') {
      const k = (R + r) / r;
      return {
        P: { x: (R + r) * Math.cos(psi) - d * Math.cos(k * psi), y: (R + r) * Math.sin(psi) - d * Math.sin(k * psi) },
        centre: { x: (R + r) * Math.cos(psi), y: (R + r) * Math.sin(psi) },
        contact: { x: R * Math.cos(psi), y: R * Math.sin(psi) },
      };
    }
    const k = (R - r) / r;                                      // inside
    return {
      P: { x: (R - r) * Math.cos(psi) + d * Math.cos(k * psi), y: (R - r) * Math.sin(psi) - d * Math.sin(k * psi) },
      centre: { x: (R - r) * Math.cos(psi), y: (R - r) * Math.sin(psi) },
      contact: { x: R * Math.cos(psi), y: R * Math.sin(psi) },
    };
  }

  // the whole curve, sampled over its period
  function curve() {
    const N = 1400, out = [];
    for (let i = 0; i <= N; i++) out.push(at(i / N).P);
    return out;
  }

  // ---------- fit the whole figure ----------
  let EXT = null;                                              // cached world extent
  function extent() {
    const pts = curve(); let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    const bump = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
    for (const p of pts) bump(p.x, p.y);
    if (S.base === 'line') { bump(0, 2 * R_WHEEL); bump(curve()[curve().length - 1].x, 0); }
    else { const R = S.ratio * R_WHEEL; bump(-R, -R); bump(R, R); }
    return { minX, maxX, minY, maxY };
  }
  function frame(w, h) {
    const e = EXT || (EXT = extent());
    const pad = 26;
    const ww = e.maxX - e.minX || 1, hh = e.maxY - e.minY || 1;
    const scale = Math.min((w - 2 * pad) / ww, (h - 2 * pad) / hh);
    const cx = (w - scale * (e.minX + e.maxX)) / 2;
    const cy = (h + scale * (e.minY + e.maxY)) / 2;             // y flips
    return { scale, X: (x) => cx + x * scale, Y: (y) => cy - y * scale };
  }

  // ---------- naming ----------
  function kind() {
    const d = S.dist, onRim = Math.abs(d - 100) <= 2;
    if (S.base === 'line') {
      if (onRim) return { name: 'a cycloid', note: 'rim on the line, a cusp each turn', cls: 'closed' };
      if (d < 100) return { name: 'a curtate cycloid', note: 'point drawn in — the cusp rounded off', cls: 'named' };
      return { name: 'a prolate cycloid', note: 'point thrown out — a loop each turn', cls: 'open' };
    }
    const R = S.ratio;
    if (S.base === 'outside') {
      if (onRim) {
        if (R === 1) return { name: 'a cardioid', note: 'one cusp — the heart curve', cls: 'closed' };
        if (R === 2) return { name: 'a nephroid', note: 'two cusps — the kidney curve', cls: 'closed' };
        return { name: 'an epicycloid', note: R + ' cusps, rolled outside', cls: 'closed' };
      }
      return { name: 'an epitrochoid', note: (d < 100 ? 'curtate' : 'prolate') + ', rolled outside', cls: 'named' };
    }
    // inside
    if (R === 2 && onRim) return { name: 'a straight line', note: 'the rim runs a diameter — Cardan', cls: 'line' };
    if (onRim) {
      if (R === 3) return { name: 'a deltoid', note: 'three cusps, rolled inside', cls: 'closed' };
      if (R === 4) return { name: 'an astroid', note: 'four cusps — the star', cls: 'closed' };
      return { name: 'a hypocycloid', note: R + ' cusps, rolled inside', cls: 'closed' };
    }
    if (R === 2) return { name: 'an ellipse', note: 'rolled inside the two-to-one circle', cls: 'named' };
    return { name: 'a hypotrochoid', note: (d < 100 ? 'curtate' : 'prolate') + ', rolled inside', cls: 'named' };
  }

  // ---------- drawing ----------
  function drawBase(ctx, F) {
    ctx.strokeStyle = withA(C.base, 0.9); ctx.lineWidth = 2;
    if (S.base === 'line') {
      ctx.beginPath(); ctx.moveTo(F.X(-R_WHEEL), F.Y(0)); ctx.lineTo(F.X(curve()[curve().length - 1].x + R_WHEEL), F.Y(0)); ctx.stroke();
    } else {
      const R = S.ratio * R_WHEEL;
      ctx.beginPath(); ctx.arc(F.X(0), F.Y(0), R * F.scale, 0, TAU); ctx.stroke();
      ctx.fillStyle = withA(C.ink, 0.35); ctx.beginPath(); ctx.arc(F.X(0), F.Y(0), 2, 0, TAU); ctx.fill();
    }
  }

  function drawCurve(ctx, F) {
    if (!S.trace) return;
    const k = kind();
    const pts = curve();
    ctx.strokeStyle = k.cls === 'line' ? C.dead : C.pen;
    ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const x = F.X(pts[i].x), y = F.Y(pts[i].y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }

  function drawCusps(ctx, F) {
    // where the carried point touches down — the cusps the verdict counts. Only the pure cycloidal
    // curves (point on the rim) have them; placed analytically at the contact points, not hunted on
    // the drawn curve, so a dot sits on a cusp exactly. A curtate or prolate curve has none.
    if (!S.trace || Math.abs(S.dist - 100) > 2) return;
    const marks = [];
    if (S.base === 'line') {
      for (let k = 0; k <= S.arches; k++) marks.push({ x: TAU * k * R_WHEEL, y: 0 });
    } else {
      const R = S.ratio * R_WHEEL;
      if (S.base === 'inside' && S.ratio === 2) return;        // the straight line: no cusp, a fold
      for (let j = 0; j < S.ratio; j++) { const a = TAU * j / S.ratio; marks.push({ x: R * Math.cos(a), y: R * Math.sin(a) }); }
    }
    for (const m of marks) {
      ctx.fillStyle = C.base; ctx.beginPath(); ctx.arc(F.X(m.x), F.Y(m.y), 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(F.X(m.x), F.Y(m.y), 3, 0, TAU); ctx.stroke();
    }
  }

  function drawWheel(ctx, F) {
    const s = at(S.phase), r = R_WHEEL;
    // the rolling wheel
    ctx.strokeStyle = withA(C.wheel, 0.8); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(F.X(s.centre.x), F.Y(s.centre.y), r * F.scale, 0, TAU); ctx.stroke();
    // its centre
    ctx.fillStyle = withA(C.wheel2, 0.9); ctx.beginPath(); ctx.arc(F.X(s.centre.x), F.Y(s.centre.y), 2.4, 0, TAU); ctx.fill();
    // the contact point where it touches the base
    ctx.fillStyle = withA(C.base2, 0.8); ctx.beginPath(); ctx.arc(F.X(s.contact.x), F.Y(s.contact.y), 2.6, 0, TAU); ctx.fill();
    // the spoke from centre to carried point
    ctx.strokeStyle = C.wheel2; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(F.X(s.centre.x), F.Y(s.centre.y)); ctx.lineTo(F.X(s.P.x), F.Y(s.P.y)); ctx.stroke();
    // the carried point — the pen now drawing the curve
    ctx.fillStyle = C.pen; ctx.beginPath(); ctx.arc(F.X(s.P.x), F.Y(s.P.y), 4.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(F.X(s.P.x), F.Y(s.P.y), 4.2, 0, TAU); ctx.stroke();
  }

  function draw() {
    const { ctx, w, h } = fit(cv, BASE_W, BASE_H);
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h);
    drawBase(ctx, F);
    drawCurve(ctx, F);
    drawCusps(ctx, F);
    drawWheel(ctx, F);
    setVerdict();
  }

  // ---------- readings / verdict ----------
  function baseLabel() { return S.base === 'line' ? 'a straight line' : (S.base === 'outside' ? 'outside a circle' : 'inside a circle'); }
  function updateReading() {
    const k = kind();
    $('r-base').textContent = baseLabel();
    if (S.base === 'line') $('r-ratio').textContent = S.arches + (S.arches === 1 ? ' arch' : ' arches');
    else $('r-ratio').textContent = 'R : r = ' + S.ratio + ' : 1';
    $('r-dist').textContent = 'd / r = ' + (S.dist / 100).toFixed(2);
    $('r-kind').textContent = k.name.replace(/^an? /, '');
  }
  function setVerdict() {
    const vEl = $('verdict'), vt = $('verdict-text'), vs = $('verdict-sub'), k = kind();
    vEl.classList.remove('v-closed', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add('v-' + k.cls);
    const lead = /^(a |an )/.test(k.name) ? '' : (/^[aeiou]/i.test(k.name) ? 'An ' : 'A ');
    vt.textContent = lead + k.name + ' — ' + k.note;
    vs.textContent = S.sweep ? 'rolling' : (S.dragging ? 'by hand' : 'ready');
  }

  // ---------- animation ----------
  function tick() {
    if (S.sweep && !RM.matches) { S.phase = (S.phase + 1 / 900) % 1; draw(); }
    requestAnimationFrame(tick);
  }
  function setSweep(p) {
    if (p && RM.matches) p = false;
    S.sweep = p; $('run-btn').setAttribute('aria-pressed', p ? 'true' : 'false');
    $('run-btn').textContent = p ? 'Pause' : 'Roll';
  }

  // ---------- controls ----------
  const ratioEl = $('ratio'), archesEl = $('arches'), distEl = $('dist');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function distLabel() {
    if (Math.abs(S.dist - 100) <= 2) return 'on the rim';
    return (S.dist < 100 ? 'inside · ' : 'past rim · ') + (S.dist / 100).toFixed(2);
  }
  function syncLabels() {
    $('b-line').setAttribute('aria-pressed', S.base === 'line' ? 'true' : 'false');
    $('b-out').setAttribute('aria-pressed', S.base === 'outside' ? 'true' : 'false');
    $('b-in').setAttribute('aria-pressed', S.base === 'inside' ? 'true' : 'false');
    $('ratio-ctl').hidden = S.base === 'line';
    $('arches-ctl').hidden = S.base !== 'line';
    ratioEl.min = S.base === 'inside' ? 2 : 1;
    $('ratio-v').textContent = S.ratio + ' × wheel';
    $('arches-v').textContent = S.arches;
    $('dist-v').textContent = distLabel();
    ratioEl.value = S.ratio; archesEl.value = S.arches; distEl.value = S.dist;
    fillSlider(ratioEl, S.ratio, +ratioEl.min, 8); fillSlider(archesEl, S.arches, 1, 5); fillSlider(distEl, S.dist, 0, 165);
    $('trace-btn').setAttribute('aria-pressed', S.trace ? 'true' : 'false');
  }
  function changed() { EXT = null; syncLabels(); updateReading(); save(); draw(); }

  function setBase(b) {
    S.base = b;
    if (b === 'inside' && S.ratio < 2) S.ratio = 2;
    changed();
    if (live) live.textContent = 'Now rolling ' + baseLabel() + '. ' + verdictSentence();
  }
  $('b-line').addEventListener('click', () => setBase('line'));
  $('b-out').addEventListener('click', () => setBase('outside'));
  $('b-in').addEventListener('click', () => setBase('inside'));
  ratioEl.addEventListener('input', () => { S.ratio = Math.max(+ratioEl.min, +ratioEl.value); changed(); });
  archesEl.addEventListener('input', () => { S.arches = +archesEl.value; changed(); });
  distEl.addEventListener('input', () => { S.dist = +distEl.value; EXT = null; syncLabels(); updateReading(); save(); draw(); });
  $('trace-btn').addEventListener('click', () => { S.trace = !S.trace; save(); syncLabels(); draw(); });
  $('run-btn').addEventListener('click', () => setSweep(!S.sweep));

  // ---------- drag: roll the wheel by hand ----------
  function phaseFromEvent(e) {
    const rect = cv.getBoundingClientRect(); const sc = rect.width / BASE_W;
    const F = frame(BASE_W, BASE_H);
    const sx = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const sy = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    const wx = (sx - F.X(0)) / F.scale, wy = -(sy - F.Y(0)) / F.scale;
    if (S.base === 'line') { const last = curve()[curve().length - 1].x; return Math.max(0, Math.min(1, wx / (last || 1))); }
    return ((Math.atan2(wy, wx) / TAU) % 1 + 1) % 1;
  }
  function startDrag(e) { S.dragging = true; S.phase = phaseFromEvent(e); draw(); cv.style.cursor = 'grabbing'; setVerdict(); e.preventDefault(); }
  function moveDrag(e) { if (!S.dragging) return; S.phase = phaseFromEvent(e); draw(); e.preventDefault(); }
  function endDrag() { if (S.dragging) { S.dragging = false; cv.style.cursor = 'grab'; draw(); } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setSweep(!S.sweep); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); setBase(S.base === 'line' ? 'outside' : S.base === 'outside' ? 'inside' : 'line'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); S.phase = (S.phase + 1 - 1 / 180) % 1; draw(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S.phase = (S.phase + 1 / 180) % 1; draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); S.dist = Math.min(165, S.dist + 3); EXT = null; syncLabels(); updateReading(); save(); draw(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); S.dist = Math.max(0, S.dist - 3); EXT = null; syncLabels(); updateReading(); save(); draw(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) setSweep(false); draw(); });
  window.addEventListener('resize', () => { EXT = null; draw(); });

  // ---------- opening state ----------
  function verdictSentence() {
    const k = kind();
    return 'The carried point traces ' + k.name + ' — ' + k.note + '.';
  }
  S.phase = RM.matches ? 0.18 : 0;
  syncLabels(); updateReading(); draw();
  if (live) {
    live.textContent = 'A wheel rolling ' + baseLabel() + (S.base === 'line' ? '' : ' ' + S.ratio + ' wheel-radii wide') + ', carrying a point ' + (S.dist / 100).toFixed(2) + ' radii from its centre. ' + verdictSentence() + ' Press space to roll it, B to change the base, and the arrow keys to step the roll or move the carried point in and out.';
  }
  requestAnimationFrame(tick);
})();
