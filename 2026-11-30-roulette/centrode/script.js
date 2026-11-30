/* Centrode — every planar motion is a roulette, shown on a rod sliding on two rails.
 *
 * A rigid body moving in the plane is, at each instant, rotating about one point: its INSTANTANEOUS CENTRE
 * of rotation, the point with zero velocity just then, found where the perpendiculars to any two points'
 * velocities cross. The locus of that point in the FIXED plane is the fixed centrode; its locus in the
 * MOVING plane, carried with the body, is the moving centrode — and the motion is exactly the moving
 * centrode rolling without slipping on the fixed one.
 *
 * The rod (length L = 1): end A = (0, L sinθ) slides the vertical rail, end B = (L cosθ, 0) the horizontal.
 *   - A moves vertically  → the centre is level with A;  B moves horizontally → the centre is above B.
 *     So the instantaneous centre is the opposite corner,  POLE = (L cosθ, L sinθ),  always |POLE| = L.
 *   - FIXED centrode  = circle radius L about the origin (the pole's track in the fixed plane).
 *   - MOVING centrode = circle radius L/2 centred on the rod's midpoint M = (L/2 cosθ, L/2 sinθ); the pole
 *     is on it (|POLE − M| = L/2), the rod is a diameter of it, and it is internally tangent to the fixed
 *     circle at the pole. The motion is this half-circle rolling inside the full one — the Cardan pair.
 *   - A carried point at fraction f from B to A is P = ((1−f)L cosθ, f L sinθ): an ELLIPSE, a circle at
 *     f = ½, the straight rail at f = 0 or 1. The family of rod lines wraps the ASTROID (L cos³θ, L sin³θ),
 *     drawn here honestly as the meeting of each rod line with its neighbour. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const L = 1;                             // rod length — one world unit

  const S = {
    ang: 35,                               // degrees — the rod's angle to the horizontal rail (the clock)
    carry: 30,                             // hundredths — carried point fraction f along the rod, B→A
    showCent: true,
    showAst: false,
    sweep: false,
    dragging: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'roulette-centrode';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ang: S.ang, carry: S.carry, showCent: S.showCent, showAst: S.showAst })); } catch (_) {} };
  const stored = load();
  if (typeof stored.ang === 'number') S.ang = ((Math.round(stored.ang) % 360) + 360) % 360;
  if (typeof stored.carry === 'number') S.carry = Math.max(0, Math.min(100, Math.round(stored.carry)));
  if (typeof stored.showCent === 'boolean') S.showCent = stored.showCent;
  if (typeof stored.showAst === 'boolean') S.showAst = stored.showAst;

  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {
      field: g('--field'), field2: g('--field-2'), rule: g('--rule'),
      ink: g('--ink'), inkSoft: g('--ink-soft'), inkFaint: g('--ink-faint'),
      base: g('--brass'), base2: g('--brass-2'),
      rod: g('--steel'), rod2: g('--steel-2'),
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
  function meet(Pa, u, Pb, v) {
    const den = u.x * v.y - u.y * v.x;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((Pb.x - Pa.x) * v.y - (Pb.y - Pa.y) * v.x) / den;
    return { x: Pa.x + t * u.x, y: Pa.y + t * u.y };
  }

  // ---------- the sliding rod ----------
  const th = () => S.ang * Math.PI / 180;
  const fVal = () => S.carry / 100;
  function geom(t) {
    const c = Math.cos(t), s = Math.sin(t), f = fVal();
    return {
      A: { x: 0, y: L * s },                       // end on the vertical rail
      B: { x: L * c, y: 0 },                        // end on the horizontal rail
      M: { x: L / 2 * c, y: L / 2 * s },            // rod midpoint — centre of the moving centrode
      pole: { x: L * c, y: L * s },                 // instantaneous centre of rotation
      P: { x: (1 - f) * L * c, y: f * L * s },      // the carried point
    };
  }
  function ellipse() {                               // the carried point's path
    const N = 240, out = [], f = fVal();
    for (let i = 0; i <= N; i++) { const t = TAU * i / N; out.push({ x: (1 - f) * L * Math.cos(t), y: f * L * Math.sin(t) }); }
    return out;
  }
  function astroid() {                               // envelope of the rod lines, as meeting of neighbours
    const N = 240, out = [], dt = 1e-3;
    for (let i = 0; i <= N; i++) {
      const t = TAU * i / N;
      const g0 = geom(t), g1 = geom(t + dt);
      const u0 = { x: g0.B.x - g0.A.x, y: g0.B.y - g0.A.y };
      const u1 = { x: g1.B.x - g1.A.x, y: g1.B.y - g1.A.y };
      out.push(meet(g0.A, u0, g1.A, u1));
    }
    return out;
  }

  // ---------- fixed fit ----------
  function frame(w, h) {
    const pad = 30, ext = L * 1.04;
    const scale = Math.min((w - 2 * pad) / (2 * ext), (h - 2 * pad) / (2 * ext));
    const cx = w / 2, cy = h / 2;
    return { scale, X: (x) => cx + x * scale, Y: (y) => cy - y * scale, cx, cy };
  }

  // ---------- naming ----------
  function kind() {
    const f = S.carry;
    if (f <= 1 || f >= 99) return { name: 'a straight line', note: 'point at the rod end — it runs the rail', cls: 'line', trace: 'a straight line' };
    if (Math.abs(f - 50) <= 1) return { name: 'a circle', note: 'the rod midpoint — the moving centrode itself', cls: 'closed', trace: 'a circle' };
    return { name: 'an ellipse', note: 'a point of the rod, carried round', cls: 'named', trace: 'an ellipse' };
  }

  // ---------- drawing ----------
  function drawRails(ctx, F) {
    const R = L * 1.04;
    ctx.strokeStyle = withA(C.base, 0.55); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(F.X(-R), F.Y(0)); ctx.lineTo(F.X(R), F.Y(0));
    ctx.moveTo(F.X(0), F.Y(-R)); ctx.lineTo(F.X(0), F.Y(R)); ctx.stroke();
  }
  function drawFixedCentrode(ctx, F) {
    if (!S.showCent) return;
    ctx.strokeStyle = withA(C.base, 0.8); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(F.X(0), F.Y(0), L * F.scale, 0, TAU); ctx.stroke();
  }
  function drawEllipse(ctx, F) {
    const k = kind(), pts = ellipse();
    ctx.strokeStyle = k.cls === 'line' ? C.dead : C.pen; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const x = F.X(pts[i].x), y = F.Y(pts[i].y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
  function drawAstroid(ctx, F) {
    if (!S.showAst) return;
    const pts = astroid();
    ctx.strokeStyle = withA(C.base2, 0.8); ctx.lineWidth = 1.8; ctx.setLineDash([5, 4]); ctx.lineJoin = 'round';
    ctx.beginPath(); let pen = false;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (!p) { pen = false; continue; }
      const x = F.X(p.x), y = F.Y(p.y); if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function drawMoving(ctx, F, g) {
    if (!S.showCent) return;
    // the moving centrode: circle radius L/2 on the rod midpoint, internally tangent at the pole
    ctx.strokeStyle = withA(C.rod, 0.72); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(F.X(g.M.x), F.Y(g.M.y), L / 2 * F.scale, 0, TAU); ctx.stroke();
    // the construction: perpendiculars to the two ends' velocities, meeting at the pole
    ctx.strokeStyle = withA(C.rod2, 0.4); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(F.X(g.A.x), F.Y(g.A.y)); ctx.lineTo(F.X(g.pole.x), F.Y(g.pole.y));   // horizontal, through A
    ctx.moveTo(F.X(g.B.x), F.Y(g.B.y)); ctx.lineTo(F.X(g.pole.x), F.Y(g.pole.y));   // vertical, through B
    ctx.stroke(); ctx.setLineDash([]);
  }
  function drawAstKiss(ctx, F, t) {
    // where the rod touches the astroid it wraps. The rod line x/(L cosθ) + y/(L sinθ) = 1 is tangent to
    // the astroid at (L cos³θ, L sin³θ): a point that lies on the line (cos³/cos + sin³/sin = 1) and on the
    // envelope. A gold dot sits there, so the wrapping is shown — the rod kissing the star, not crossing it.
    if (!S.showAst) return;
    const c = Math.cos(t), s = Math.sin(t);
    const k = { x: L * c * c * c, y: L * s * s * s };
    ctx.fillStyle = C.base; ctx.beginPath(); ctx.arc(F.X(k.x), F.Y(k.y), 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(F.X(k.x), F.Y(k.y), 3, 0, TAU); ctx.stroke();
  }

  function drawRod(ctx, F, g) {
    // the rod
    ctx.strokeStyle = C.rod2; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(F.X(g.A.x), F.Y(g.A.y)); ctx.lineTo(F.X(g.B.x), F.Y(g.B.y)); ctx.stroke();
    ctx.lineCap = 'butt';
    // the rod's ends riding the rails
    ctx.fillStyle = C.base2;
    for (const e of [g.A, g.B]) { ctx.beginPath(); ctx.arc(F.X(e.x), F.Y(e.y), 3, 0, TAU); ctx.fill(); }
    // the instantaneous centre of rotation — the pole, where the two centrodes touch
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(F.X(g.pole.x), F.Y(g.pole.y), 4.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(F.X(g.pole.x), F.Y(g.pole.y), 4.4, 0, TAU); ctx.stroke();
    // the carried point — the pen drawing the ellipse
    ctx.fillStyle = C.pen; ctx.beginPath(); ctx.arc(F.X(g.P.x), F.Y(g.P.y), 4.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(F.X(g.P.x), F.Y(g.P.y), 4.2, 0, TAU); ctx.stroke();
  }

  function draw() {
    const { ctx, w, h } = fit(cv, BASE_W, BASE_H);
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), g = geom(th());
    drawRails(ctx, F);
    drawAstroid(ctx, F);
    drawFixedCentrode(ctx, F);
    drawEllipse(ctx, F);
    drawMoving(ctx, F, g);
    drawAstKiss(ctx, F, th());
    drawRod(ctx, F, g);
    setVerdict();
  }

  // ---------- readings / verdict ----------
  function updateReading() {
    const k = kind();
    $('r-fixed').textContent = 'circle, r = ' + L.toFixed(2);
    $('r-moving').textContent = 'circle, r = ' + (L / 2).toFixed(2);
    $('r-roll').textContent = '2 : 1, inside';
    $('r-trace').textContent = k.trace;
  }
  function setVerdict() {
    const vEl = $('verdict'), vt = $('verdict-text'), vs = $('verdict-sub'), k = kind();
    vEl.classList.remove('v-closed', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add('v-' + k.cls);
    vt.textContent = k.name[0].toUpperCase() + k.name.slice(1) + ' — ' + k.note;
    vs.textContent = S.sweep ? 'sliding' : (S.dragging ? 'by hand' : 'ready');
  }

  // ---------- animation ----------
  function tick() {
    if (S.sweep && !RM.matches) { S.ang = (S.ang + 0.5) % 360; draw(); }
    requestAnimationFrame(tick);
  }
  function setSweep(p) {
    if (p && RM.matches) p = false;
    S.sweep = p; $('run-btn').setAttribute('aria-pressed', p ? 'true' : 'false');
    $('run-btn').textContent = p ? 'Pause' : 'Slide';
  }

  // ---------- controls ----------
  const angEl = $('ang'), carryEl = $('carry');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('ang-v').textContent = S.ang + '°';
    $('carry-v').textContent = (S.carry / 100).toFixed(2) + ' along';
    angEl.value = S.ang; carryEl.value = S.carry;
    fillSlider(angEl, S.ang, 0, 359); fillSlider(carryEl, S.carry, 0, 100);
    $('cent-btn').setAttribute('aria-pressed', S.showCent ? 'true' : 'false');
    $('ast-btn').setAttribute('aria-pressed', S.showAst ? 'true' : 'false');
  }
  function changed() { syncLabels(); updateReading(); save(); draw(); }

  angEl.addEventListener('input', () => { S.ang = +angEl.value; changed(); });
  carryEl.addEventListener('input', () => { S.carry = +carryEl.value; changed(); });
  $('cent-btn').addEventListener('click', () => { S.showCent = !S.showCent; save(); syncLabels(); draw(); });
  $('ast-btn').addEventListener('click', () => { S.showAst = !S.showAst; save(); syncLabels(); draw(); });
  $('run-btn').addEventListener('click', () => setSweep(!S.sweep));

  // ---------- drag: slide the rod ----------
  function angFromEvent(e) {
    const rect = cv.getBoundingClientRect(); const sc = rect.width / BASE_W;
    const F = frame(BASE_W, BASE_H);
    const sx = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const sy = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    const wx = (sx - F.cx) / F.scale, wy = -(sy - F.cy) / F.scale;
    return ((Math.round(Math.atan2(wy, wx) * 180 / Math.PI) % 360) + 360) % 360;
  }
  function startDrag(e) { S.dragging = true; S.ang = angFromEvent(e); changed(); cv.style.cursor = 'grabbing'; e.preventDefault(); }
  function moveDrag(e) { if (!S.dragging) return; S.ang = angFromEvent(e); changed(); e.preventDefault(); }
  function endDrag() { if (S.dragging) { S.dragging = false; cv.style.cursor = 'grab'; draw(); } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setSweep(!S.sweep); }
    else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); $('cent-btn').click(); }
    else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); $('ast-btn').click(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); S.ang = (S.ang + 356) % 360; changed(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S.ang = (S.ang + 4) % 360; changed(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); S.carry = Math.min(100, S.carry + 2); changed(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); S.carry = Math.max(0, S.carry - 2); changed(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) setSweep(false); draw(); });
  window.addEventListener('resize', draw);

  // ---------- opening state ----------
  syncLabels(); updateReading(); draw();
  if (live) {
    const k = kind();
    live.textContent = 'A rod of length one sliding with its ends on two rails. At each instant it turns about one point — the instantaneous centre, the opposite corner of the rectangle — which stays a rod’s length from the corner, so the fixed centrode is a circle of radius one and the moving centrode, carried in the rod, a circle of radius one half; the motion is the small circle rolling inside the big one, two to one. The carried point here traces ' + k.trace + '. Press space to slide the rod, C to show or hide the centrodes, A the astroid the rod wraps, and the arrow keys to slide it or move the carried point along the rod.';
  }
  requestAnimationFrame(tick);
})();
