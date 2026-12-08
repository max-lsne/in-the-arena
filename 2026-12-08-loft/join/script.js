/* Join — two cubic Bézier pieces welded at a shared end point, and the ladder of continuity at the weld.
 *
 * Piece A has control points A0,A1,A2,J; piece B has J,B1,B2,B3. A cubic's end derivatives are
 *
 *        A'(1) = 3(J − A2)      B'(0) = 3(B1 − J)            (first — direction and speed)
 *        A''(1) = 6(A1 − 2A2 + J)   B''(0) = 6(J − 2B1 + B2) (second — curvature)
 *
 * so the weld climbs a ladder, each rung one more handle pinned:
 *   C⁰  shared point — they meet (always, here);
 *   G¹  A'(1) ∥ B'(0) — handles collinear through J, tangent continuous;
 *   C¹  A'(1) = B'(0) — equal, i.e. B1 = 2J − A2, the near handle reflected through J;
 *   C²  also A''(1) = B''(0) — with C¹ that is B2 = A1 − 4A2 + 4J, a shared osculating circle.
 * The verdict is MEASURED from the live handles; the lock and the presets only arrange them for you.
 * Drawing uses an isotropic square frame so the osculating circles come out round. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;

  const sub = (a, b) => ({ u: a.u - b.u, v: a.v - b.v });
  const add = (a, b) => ({ u: a.u + b.u, v: a.v + b.v });
  const sc = (a, k) => ({ u: a.u * k, v: a.v * k });
  const dot = (a, b) => a.u * b.u + a.v * b.v;
  const crs = (a, b) => a.u * b.v - a.v * b.u;
  const mag = (a) => Math.hypot(a.u, a.v);

  const DEF = () => ({
    A0: { u: 0.10, v: 0.48 }, A1: { u: 0.26, v: 0.66 }, A2: { u: 0.42, v: 0.60 },
    J: { u: 0.52, v: 0.52 }, B1: { u: 0.62, v: 0.44 }, B2: { u: 0.66, v: 0.34 }, B3: { u: 0.90, v: 0.46 },
  });

  const S = { P: DEF(), mode: 'fair', locked: true, r: 1, circles: false, drag: null };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'loft-join';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ P: S.P, mode: S.mode, locked: S.locked, r: S.r, circles: S.circles })); } catch (_) {} };

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = { field: g('--field'), field2: g('--field-2'), rule: g('--rule'), ink: g('--ink'), inkSoft: g('--ink-soft'),
      inkFaint: g('--ink-faint'), lath: g('--lath'), lath2: g('--lath-2'), pin: g('--pin'), pin2: g('--pin-2'),
      curve: g('--curve'), curve2: g('--curve-2'), keep: g('--keep'), drift: g('--drift'), dead: g('--dead') };
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  const cv = $('fig');
  const BASE_W = 520, BASE_H = 460;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE_W, h = w * BASE_H / BASE_W;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`; }
  // isotropic, centred square frame — a unit of u equals a unit of v on screen, so circles are round
  function frame(w, h) {
    const padX = 34, padY = 34, aw = w - 2 * padX, ah = h - 2 * padY, s = Math.min(aw, ah);
    const ox = padX + (aw - s) / 2, oy = padY + (ah - s) / 2;
    return { s, X: (u) => ox + u * s, Y: (v) => oy + (1 - v) * s, invX: (px) => (px - ox) / s, invY: (py) => 1 - (py - oy) / s };
  }

  const bez = (P, t) => { let c = P; while (c.length > 1) { const n = []; for (let i = 0; i < c.length - 1; i++) n.push(add(sc(c[i], 1 - t), sc(c[i + 1], t))); c = n; } return c[0]; };
  const pieceA = () => [S.P.A0, S.P.A1, S.P.A2, S.P.J];
  const pieceB = () => [S.P.J, S.P.B1, S.P.B2, S.P.B3];

  // ---- enforce the locked continuity: derive dependent handles from the independent ones ----
  function applyLock() {
    if (!S.locked) return;
    const P = S.P, vIn = sub(P.J, P.A2);
    if (S.mode === 'smooth') { P.B1 = add(P.J, sc(vIn, S.r)); }
    else if (S.mode === 'fair') { S.r = 1; P.B1 = add(P.J, vIn); P.B2 = add(sub(P.A1, sc(P.A2, 4)), sc(P.J, 4)); }
  }
  function setMode(m) {
    S.mode = m;
    if (m === 'corner') { S.locked = false; const vIn = sub(S.P.J, S.P.A2), L = mag(vIn) || 0.15, a = 1.0; const dir = { u: vIn.u / (mag(vIn) || 1), v: vIn.v / (mag(vIn) || 1) }; const rot = { u: dir.u * Math.cos(a) - dir.v * Math.sin(a), v: dir.u * Math.sin(a) + dir.v * Math.cos(a) }; S.P.B1 = add(S.P.J, sc(rot, L)); }
    else {
      S.locked = true; S.r = 1; applyLock();                                   // applyLock sets B1 (both) and, for fair, B2 to the C² point
      if (m === 'smooth') S.P.B2 = add(sc(S.P.J, 2), sc(S.P.A1, -1));           // mirror the far handle too: C¹, but not generally C²
    }
    clampAll(); syncLabels(); save(); updateReading(); needDraw = true; announce();
  }
  function clampAll() { for (const k in S.P) { S.P[k].u = Math.max(0.03, Math.min(0.97, S.P[k].u)); S.P[k].v = Math.max(0.05, Math.min(0.95, S.P[k].v)); } }

  // ---- measured continuity, from the live handles ----
  function measure() {
    const P = S.P, vIn = sub(P.J, P.A2), vOut = sub(P.B1, P.J);
    const mi = mag(vIn), mo = mag(vOut);
    const turn = (mi < 1e-6 || mo < 1e-6) ? 180 : Math.atan2(Math.abs(crs(vIn, vOut)), dot(vIn, vOut)) * 180 / Math.PI;
    const ratio = mi < 1e-6 ? 0 : mo / mi;
    const aligned = mi > 1e-5 && mo > 1e-5 && turn < 0.8;
    const isC1 = aligned && Math.abs(ratio - 1) < 0.02;
    const aIn = add(sub(P.A1, sc(P.A2, 2)), P.J), aOut = add(sub(P.J, sc(P.B1, 2)), P.B2);
    const curvGap = mag(sub(aOut, aIn));
    const isC2 = isC1 && curvGap < 0.02;
    let rung, cls, text, sub2;
    if (!aligned) { rung = 'corner'; cls = 'line'; text = 'A corner — C⁰ only'; sub2 = 'C⁰'; }
    else if (!isC1) { rung = 'tangent'; cls = 'open'; text = 'Tangent — G¹ only'; sub2 = 'G¹'; }
    else if (!isC2) { rung = 'smooth'; cls = 'named'; text = 'Smooth — C¹'; sub2 = 'C¹'; }
    else { rung = 'fair'; cls = 'smooth'; text = 'Fair — curvature matched'; sub2 = 'C²'; }
    return { vIn, vOut, turn, ratio, aligned, isC1, isC2, curvGap, rung, cls, text, sub2 };
  }

  // curvature + osculating centre of a cubic at one end (endPt is P[3] for A at t=1, P[0] for B at t=0)
  function osc(d, dd, endPt) {
    const md = mag(d); if (md < 1e-6) return null;
    const k = crs(d, dd) / (md * md * md);            // signed curvature
    if (Math.abs(k) < 0.08) return null;               // too straight to draw a circle
    const T = { u: d.u / md, v: d.v / md }, N = { u: -T.v, v: T.u };
    const R = 1 / k;                                   // signed; centre = P + N*R
    return { c: add(endPt, sc(N, R)), R: Math.abs(R) };
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), P = S.P, m = measure();

    // handle legs (control polygon), slate dashed; across-weld legs drawn solid and bolder
    ctx.lineJoin = 'round';
    const leg = (p, q, bold) => { ctx.strokeStyle = withA(C.lath, bold ? 0.9 : 0.6); ctx.lineWidth = bold ? 1.8 : 1.2; ctx.setLineDash(bold ? [] : [5, 4]); ctx.beginPath(); ctx.moveTo(F.X(p.u), F.Y(p.v)); ctx.lineTo(F.X(q.u), F.Y(q.v)); ctx.stroke(); };
    leg(P.A0, P.A1, false); leg(P.A1, P.A2, false); leg(P.A2, P.J, true);
    leg(P.J, P.B1, true); leg(P.B1, P.B2, false); leg(P.B2, P.B3, false);
    ctx.setLineDash([]);

    // the two pieces
    const drawPiece = (pts, col) => { ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); for (let j = 0; j <= 160; j++) { const b = bez(pts, j / 160); const X = F.X(b.u), Y = F.Y(b.v); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.stroke(); };
    drawPiece(pieceA(), C.curve);
    drawPiece(pieceB(), C.curve2);

    // osculating circles
    if (S.circles) {
      const A = pieceA(), B = pieceB();
      const dA = sc(sub(A[3], A[2]), 3), ddA = sc(add(sub(A[1], sc(A[2], 2)), A[3]), 6);
      const dB = sc(sub(B[1], B[0]), 3), ddB = sc(add(sub(B[0], sc(B[1], 2)), B[2]), 6);
      const oA = osc(dA, ddA, A[3]), oB = osc(dB, ddB, B[0]);
      ctx.setLineDash([3, 4]); ctx.lineWidth = 1.4;
      if (oA) { ctx.strokeStyle = withA(C.curve, 0.8); ctx.beginPath(); ctx.arc(F.X(oA.c.u), F.Y(oA.c.v), oA.R * F.s, 0, TAU); ctx.stroke(); }
      if (oB) { ctx.strokeStyle = withA(C.curve2, 0.8); ctx.beginPath(); ctx.arc(F.X(oB.c.u), F.Y(oB.c.v), oB.R * F.s, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]);
    }

    // control handles
    const depB1 = S.locked && (S.mode === 'smooth' || S.mode === 'fair');
    const depB2 = S.locked && S.mode === 'fair';
    const pt = (p, label, driven) => {
      const X = F.X(p.u), Y = F.Y(p.v);
      if (driven) { ctx.fillStyle = C.field; ctx.beginPath(); ctx.arc(X, Y, 5.5, 0, TAU); ctx.fill(); ctx.strokeStyle = withA(C.pin, 0.7); ctx.lineWidth = 1.6; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.arc(X, Y, 5.5, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
      else { ctx.fillStyle = (S.drag === label) ? C.pin2 : C.pin; ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.fill(); ctx.strokeStyle = C.field; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 6, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = C.inkFaint; ctx.font = '600 10px ' + "'JetBrains Mono', monospace"; ctx.textAlign = 'center'; ctx.fillText(label, X, Y - 11);
    };
    pt(P.A0, 'A0', false); pt(P.A1, 'A1', false); pt(P.A2, 'A2', false);
    pt(P.B1, 'B1', depB1); pt(P.B2, 'B2', depB2); pt(P.B3, 'B3', false);

    // the weld, coloured by verdict
    const weldCol = m.rung === 'fair' ? C.keep : m.rung === 'smooth' ? C.curve : m.rung === 'tangent' ? C.drift : C.dead;
    const JX = F.X(P.J.u), JY = F.Y(P.J.v);
    ctx.fillStyle = weldCol; ctx.beginPath(); ctx.arc(JX, JY, 8, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(JX, JY, 8, 0, TAU); ctx.stroke();
    ctx.fillStyle = C.inkFaint; ctx.font = '600 10px ' + "'JetBrains Mono', monospace"; ctx.textAlign = 'center'; ctx.fillText('J', JX, JY - 13);

    setVerdict(m);
  }

  // ---- readings / verdict ----
  function updateReading() {
    const m = measure();
    $('r-cont').textContent = m.sub2 + ' · ' + m.rung;
    $('r-turn').textContent = m.turn.toFixed(1) + '°';
    $('r-ratio').textContent = m.ratio.toFixed(2);
    $('r-curv').textContent = !m.isC1 ? '—' : (m.curvGap < 0.02 ? 'matched' : 'off by ' + m.curvGap.toFixed(2));
    const rung = { corner: 0.15, tangent: 0.5, smooth: 0.78, fair: 1 }[m.rung];
    $('c-bar').style.width = (rung * 100).toFixed(0) + '%';
    $('c-val').textContent = m.sub2;
    $('pull-v').textContent = S.r.toFixed(2);
    $('mode-v').textContent = S.mode;
  }
  function setVerdict(m) {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add('v-' + m.cls);
    $('verdict-text').textContent = m.text;
    $('verdict-sub').textContent = S.drag ? 'by hand' : m.sub2;
  }

  // ---- controls ----
  const pullEl = $('pull');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    [...$('mode').querySelectorAll('button')].forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.mode ? 'true' : 'false'));
    pullEl.value = S.r; fillSlider(pullEl, S.r, 0.3, 1.8);
    const pullActive = S.locked && S.mode === 'smooth';
    pullEl.disabled = !pullActive; pullEl.style.opacity = pullActive ? '1' : '0.45';
    $('lock-btn').setAttribute('aria-pressed', S.locked ? 'true' : 'false'); $('lock-btn').textContent = S.locked ? 'Unlock join' : 'Lock join';
    $('circ-btn').setAttribute('aria-pressed', S.circles ? 'true' : 'false');
    $('pull-v').textContent = S.r.toFixed(2); $('mode-v').textContent = S.mode;
  }

  [...$('mode').querySelectorAll('button')].forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
  pullEl.addEventListener('input', () => { S.r = +pullEl.value; if (S.locked && S.mode === 'smooth') applyLock(); clampAll(); syncLabels(); updateReading(); save(); needDraw = true; });
  $('lock-btn').addEventListener('click', () => { S.locked = !S.locked; if (S.locked) applyLock(); clampAll(); syncLabels(); updateReading(); save(); needDraw = true; announce(); });
  $('circ-btn').addEventListener('click', () => { S.circles = !S.circles; syncLabels(); save(); needDraw = true; });
  $('reset-btn').addEventListener('click', () => { S.P = DEF(); S.mode = 'fair'; S.locked = true; S.r = 1; applyLock(); syncLabels(); updateReading(); save(); needDraw = true; announce(); });

  // ---- pointer ----
  function pos(e) { const rect = cv.getBoundingClientRect(), sc2 = rect.width / BASE_W, F = frame(BASE_W, BASE_H); const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc2, py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc2; return { u: F.invX(px), v: F.invY(py) }; }
  function draggableKeys() {
    const keys = ['A0', 'A1', 'A2', 'J', 'B3'];
    if (!(S.locked && (S.mode === 'smooth' || S.mode === 'fair'))) keys.push('B1');
    if (!(S.locked && S.mode === 'fair')) keys.push('B2');
    return keys;
  }
  function nearest(p) {
    const F = frame(BASE_W, BASE_H); let best = null, bd = 1e9;
    for (const k of draggableKeys()) { const dx = F.X(S.P[k].u) - F.X(p.u), dy = F.Y(S.P[k].v) - F.Y(p.v), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
    return bd < 24 * 24 ? best : null;
  }
  function startDrag(e) { const k = nearest(pos(e)); if (k) { S.drag = k; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) {
    if (!S.drag) return; const p = pos(e);
    S.P[S.drag].u = Math.max(0.03, Math.min(0.97, p.u));
    S.P[S.drag].v = Math.max(0.05, Math.min(0.95, p.v));
    applyLock(); updateReading(); needDraw = true; e.preventDefault();
  }
  function endDrag() { if (S.drag) { S.drag = null; cv.style.cursor = 'grab'; save(); announce(); needDraw = true; } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'l' || e.key === 'L') { e.preventDefault(); $('lock-btn').click(); }
    else if (e.key === 'o' || e.key === 'O') { e.preventDefault(); $('circ-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); setMode('corner'); }
    else if (e.key === '2') { e.preventDefault(); setMode('smooth'); }
    else if (e.key === '3') { e.preventDefault(); setMode('fair'); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reset-btn').click(); }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return; const m = measure();
    const word = { corner: 'a corner — the pieces meet but turn apart, C⁰ only', tangent: 'a tangent join — the handles line up in direction but not length, G¹', smooth: 'a smooth join — the handles are equal across the weld, C¹', fair: 'a fair join — the curvature matches too, C², a shared osculating circle' }[m.rung];
    live.textContent = 'Two cubic Bézier pieces welded at J: ' + word + '. The turn across the weld is ' + m.turn.toFixed(1) + ' degrees, the speed ratio ' + m.ratio.toFixed(2) + '.';
  }

  // ---- loop (draw-on-demand) ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (stored.P && stored.P.A0) { try { for (const k in S.P) if (stored.P[k]) S.P[k] = { u: +stored.P[k].u, v: +stored.P[k].v }; } catch (_) {} }
  if (stored.mode === 'corner' || stored.mode === 'smooth' || stored.mode === 'fair') S.mode = stored.mode;
  if (typeof stored.locked === 'boolean') S.locked = stored.locked;
  if (typeof stored.r === 'number') S.r = Math.max(0.3, Math.min(1.8, stored.r));
  if (typeof stored.circles === 'boolean') S.circles = stored.circles;
  applyLock(); clampAll(); syncLabels(); updateReading(); announce(); draw();
  requestAnimationFrame(tick);
})();
