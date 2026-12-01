/* Basis — a clamped uniform B-spline, built from its control polygon.
 *
 * Control points P_0..P_n, degree p, clamped-uniform knot vector U (length n+p+2): the first p+1 knots are
 * 0, the last p+1 are 1, the interior n−p knots are evenly spaced. The curve on the domain [0,1] is
 *
 *        C(u) = Σ_i P_i · N_{i,p}(u) ,
 *
 * with the Cox–de Boor basis functions
 *        N_{i,0}(u) = 1 on [U_i, U_{i+1}), else 0
 *        N_{i,p}(u) = (u−U_i)/(U_{i+p}−U_i) · N_{i,p−1}(u) + (U_{i+p+1}−u)/(U_{i+p+1}−U_{i+1}) · N_{i+1,p−1}(u)
 * (terms with zero denominator dropped). Each N_{i,p} is nonzero on only p+1 spans — the locality the page is
 * about. Points come not from the sum but from DE BOOR'S algorithm: in the span k containing u, the p+1
 * control points P_{k−p..k} are folded, level by level, by weighted averages
 *        d_j^r = (1−a) d_{j−1}^{r−1} + a d_j^{r−1} ,   a = (u − U_i)/(U_{i+p−r+1} − U_i)
 * down to the single point d_k^p = C(u) — de Casteljau on a knot vector, pure repeated lerps. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    P: [],                     // control points [{x,y}] in world [-1.1,1.1]
    deg: 3,                    // degree p
    u: 0.5,                    // de Boor parameter
    showBasis: false,
    sweep: false,
    drag: -1,                  // control point index being dragged
    U: [],                     // knot vector
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'spline-basis';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ P: S.P, deg: S.deg, u: S.u, showBasis: S.showBasis })); } catch (_) {} };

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

  // ---------- knot vector ----------
  function buildKnots() {
    const n = S.P.length - 1, p = Math.min(S.deg, n), L = n + p + 2;
    const U = new Array(L);
    for (let i = 0; i < L; i++) U[i] = i <= p ? 0 : i >= n + 1 ? 1 : (i - p) / (n - p + 1);
    S.U = U; S._p = p; S._n = n;
  }
  const spanCount = () => (S._n - S._p + 1);

  function findSpan(u) {
    const n = S._n, p = S._p;
    if (u >= 1) return n;
    let k = p; while (k < n && u >= S.U[k + 1]) k++;
    return k;
  }

  // ---------- de Boor: point, with the triangular scaffold ----------
  function deBoor(u) {
    const p = S._p, U = S.U, k = findSpan(u);
    const d = [];
    for (let j = 0; j <= p; j++) { const P = S.P[k - p + j]; d[j] = { x: P.x, y: P.y }; }
    const levels = [d.map((q) => ({ x: q.x, y: q.y }))];
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const i = k - p + j;
        const den = U[i + p - r + 1] - U[i];
        const a = den > 1e-12 ? (u - U[i]) / den : 0;
        d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y };
      }
      levels.push(d.slice(r).map((q) => ({ x: q.x, y: q.y })));
    }
    return { point: d[p], levels, span: k };
  }
  function evalPoint(u) {
    const p = S._p, U = S.U, k = findSpan(u);
    const d = [];
    for (let j = 0; j <= p; j++) { const P = S.P[k - p + j]; d[j] = { x: P.x, y: P.y }; }
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const i = k - p + j, den = U[i + p - r + 1] - U[i], a = den > 1e-12 ? (u - U[i]) / den : 0;
      d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y };
    }
    return d[p];
  }

  // ---------- Cox–de Boor basis, for the bumps ----------
  function cox(i, deg, u) {
    const U = S.U;
    if (deg === 0) return (u >= U[i] && u < U[i + 1]) ? 1 : 0;
    let a = 0, b = 0;
    const d1 = U[i + deg] - U[i]; if (d1 > 1e-12) a = (u - U[i]) / d1 * cox(i, deg - 1, u);
    const d2 = U[i + deg + 1] - U[i + 1]; if (d2 > 1e-12) b = (U[i + deg + 1] - u) / d2 * cox(i + 1, deg - 1, u);
    return a + b;
  }

  // the control points whose basis is nonzero at u — the span's p+1 points
  function activeRange(u) { const k = findSpan(u), p = S._p; return [k - p, k]; }
  // the parameter range a control point governs: [U_i, U_{i+p+1}]
  function influence(i) { const p = S._p; return [S.U[i], S.U[i + p + 1]]; }

  // ---------- frame ----------
  function frame(w, h) {
    const padX = 30, padY = 24;
    const basis = S.showBasis;
    const bot2 = basis ? h * 0.60 : h - padY;
    const scale = Math.min((w - 2 * padX) / 2.2, (bot2 - padY) / 2.2);
    const cx = w / 2, cyc = (padY + bot2) / 2;
    const bTop = h * 0.67, bBot = h - 18;
    return {
      X: (x) => cx + x * scale, Y: (y) => cyc - y * scale,
      invX: (px) => (px - cx) / scale, invY: (py) => (cyc - py) / scale,
      BX: (u) => padX + u * (w - 2 * padX),
      BY: (v, vmax) => bBot - (v / vmax) * (bBot - bTop - 4),
      band: { top: bTop, bot: bBot },
    };
  }

  // ---------- drawing ----------
  function draw() {
    const { ctx, w, h } = fit();
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h), p = S._p, n = S._n;

    // control polygon
    ctx.strokeStyle = withA(C.lath, 0.8); ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const X = F.X(S.P[i].x), Y = F.Y(S.P[i].y); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke(); ctx.setLineDash([]);

    // influence highlight (dragged / active point) — the stretch of curve it owns
    const hiI = S.drag >= 0 ? S.drag : -1;
    const hi = hiI >= 0 ? influence(hiI) : null;

    // the B-spline curve, in two passes: base, then a brighter overlay on the influenced stretch
    const N = 500;
    ctx.strokeStyle = C.curve; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= N; j++) { const u = j / N, q = evalPoint(u), X = F.X(q.x), Y = F.Y(q.y); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
    if (hi) {
      ctx.strokeStyle = withA(C.pin, 0.9); ctx.lineWidth = 4.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); let pen = false;
      for (let j = 0; j <= N; j++) {
        const u = j / N; if (u < hi[0] || u > hi[1]) { pen = false; continue; }
        const q = evalPoint(u), X = F.X(q.x), Y = F.Y(q.y); if (pen) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); pen = true; }
      }
      ctx.stroke();
    }

    // de Boor scaffold
    if (S.sweep || S._showScaffold) drawScaffold(ctx, F);

    // control points
    const [a0, a1] = activeRange(S.u);
    for (let i = 0; i <= n; i++) {
      const X = F.X(S.P[i].x), Y = F.Y(S.P[i].y);
      const active = (S.sweep || S._showScaffold) && i >= a0 && i <= a1;
      ctx.fillStyle = (i === S.drag) ? C.pin2 : (active ? C.pin : withA(C.pin, 0.55));
      ctx.beginPath(); ctx.arc(X, Y, i === S.drag ? 6 : 5.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(X, Y, i === S.drag ? 6 : 5.2, 0, TAU); ctx.stroke();
    }

    // basis functions
    if (S.showBasis) drawBasis(ctx, F);
    setVerdict();
  }

  function drawScaffold(ctx, F) {
    const db = deBoor(S.u), lv = db.levels;
    for (let r = 1; r < lv.length; r++) {
      const pts = lv[r];
      ctx.strokeStyle = withA(C.lath2, 0.35 + 0.1 * r); ctx.lineWidth = 1.2; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let j = 0; j < pts.length; j++) { const X = F.X(pts[j].x), Y = F.Y(pts[j].y); j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
      ctx.fillStyle = withA(C.lath, 0.6);
      for (const q of pts) { ctx.beginPath(); ctx.arc(F.X(q.x), F.Y(q.y), 2.6, 0, TAU); ctx.fill(); }
    }
    // the point on the curve
    const q = db.point;
    ctx.fillStyle = C.curve; ctx.beginPath(); ctx.arc(F.X(q.x), F.Y(q.y), 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.field; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(F.X(q.x), F.Y(q.y), 5, 0, TAU); ctx.stroke();
  }

  function drawBasis(ctx, F) {
    const B = F.band, n = S._n, p = S._p, M = 260;
    // divider
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.BX(0), B.top - 8); ctx.lineTo(F.BX(1), B.top - 8); ctx.stroke();
    // baseline
    ctx.strokeStyle = withA(C.inkFaint, 0.4);
    ctx.beginPath(); ctx.moveTo(F.BX(0), B.bot); ctx.lineTo(F.BX(1), B.bot); ctx.stroke();
    // knot ticks
    ctx.fillStyle = withA(C.inkFaint, 0.6);
    for (let i = 0; i < S.U.length; i++) { const x = F.BX(S.U[i]); ctx.fillRect(x - 0.5, B.bot, 1, 4); }
    // the dragged point's influence interval [U_i, U_{i+p+1}] — the only u where its bump lives
    if (S.drag >= 0) {
      const inf = influence(S.drag);
      ctx.fillStyle = withA(C.pin, 0.1);
      ctx.fillRect(F.BX(inf[0]), B.top - 6, F.BX(inf[1]) - F.BX(inf[0]), B.bot - (B.top - 6));
    }
    // each basis bump
    const [a0, a1] = activeRange(S.u);
    for (let i = 0; i <= n; i++) {
      const on = i >= a0 && i <= a1;
      if (i === S.drag) { ctx.strokeStyle = C.pin; ctx.lineWidth = 2.4; }
      else { ctx.strokeStyle = on ? C.lath2 : withA(C.lath, 0.5); ctx.lineWidth = on ? 2 : 1.3; }
      ctx.lineJoin = 'round';
      ctx.beginPath(); let started = false;
      for (let j = 0; j <= M; j++) {
        const u = Math.min(0.99999, j / M), v = cox(i, p, u);
        const X = F.BX(u), Y = F.BY(v, 1.05);
        if (started) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); started = true; }
      }
      ctx.stroke();
    }
    // the current u, and the active bumps' values there
    const ux = F.BX(S.u);
    ctx.strokeStyle = withA(C.curve, 0.7); ctx.lineWidth = 1.4; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(ux, B.top - 6); ctx.lineTo(ux, B.bot); ctx.stroke(); ctx.setLineDash([]);
    for (let i = a0; i <= a1; i++) {
      const v = cox(i, p, S.u); if (v < 1e-4) continue;
      ctx.fillStyle = C.curve; ctx.beginPath(); ctx.arc(ux, F.BY(v, 1.05), 3, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = C.inkFaint; ctx.font = '11px ui-monospace, monospace'; ctx.textAlign = 'left';
    ctx.fillText('basis bumps  Nᵢ,' + p + '  (sum to 1 at every u)', F.BX(0) + 2, B.top + 6);
  }

  // ---------- verdict / reading ----------
  const degWord = (p) => p === 1 ? 'Polyline (degree 1)' : p === 2 ? 'Quadratic B-spline' : 'Cubic B-spline';
  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    vEl.classList.add(S._p === 1 ? 'v-line' : 'v-named');
    $('verdict-text').textContent = degWord(S._p);
    $('verdict-sub').textContent = S.sweep ? 'sweeping' : (S.drag >= 0 ? 'by hand' : 'ready');
  }
  function updateReading() {
    const p = S._p;
    $('r-deg').textContent = p + (p === 1 ? ' (linear)' : p === 2 ? ' (quadratic)' : ' (cubic)');
    $('r-pts').textContent = S.P.length;
    $('r-knots').textContent = 'clamped uniform';
    $('r-spans').textContent = spanCount();
    $('r-cont').textContent = p <= 1 ? 'C⁰ at the joins' : 'C' + (p - 1) + ' between spans';
  }

  // ---------- controls ----------
  const ptsEl = $('pts'), uEl = $('uparam');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    for (const d of [1, 2, 3]) $('d-' + d).setAttribute('aria-pressed', S.deg === d ? 'true' : 'false');
    $('pts-v').textContent = S.P.length;
    $('uparam-v').textContent = 'u = ' + S.u.toFixed(2);
    ptsEl.value = S.P.length; uEl.value = Math.round(S.u * 1000);
    fillSlider(ptsEl, S.P.length, 4, 9); fillSlider(uEl, S.u * 1000, 0, 1000);
    $('basis-btn').setAttribute('aria-pressed', S.showBasis ? 'true' : 'false');
    $('deboor-btn').setAttribute('aria-pressed', S.sweep ? 'true' : 'false');
  }
  function changed() { buildKnots(); syncLabels(); updateReading(); save(); draw(); }

  function setDeg(d) { S.deg = d; changed(); announce(); }
  $('d-1').addEventListener('click', () => setDeg(1));
  $('d-2').addEventListener('click', () => setDeg(2));
  $('d-3').addEventListener('click', () => setDeg(3));
  ptsEl.addEventListener('input', () => setPtCount(+ptsEl.value));
  uEl.addEventListener('input', () => { S.u = +uEl.value / 1000; S._showScaffold = true; syncLabels(); draw(); });
  $('basis-btn').addEventListener('click', () => { S.showBasis = !S.showBasis; changed(); });
  $('deboor-btn').addEventListener('click', () => setSweep(!S.sweep));
  $('scatter-btn').addEventListener('click', () => { S.P = scatter(S.P.length); changed(); announce(); });

  function setSweep(on) {
    if (on && RM.matches) on = false;
    S.sweep = on; S._showScaffold = on;
    $('deboor-btn').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('deboor-btn').textContent = on ? 'Pause sweep' : 'de Boor sweep';
    draw();
  }
  function setPtCount(m) {
    const cur = S.P.length;
    if (m > cur) { while (S.P.length < m) { const a = S.P[S.P.length - 2], b = S.P[S.P.length - 1]; S.P.push({ x: b.x + (b.x - a.x) * 0.6, y: b.y + (b.y - a.y) * 0.6 }); clampPt(S.P[S.P.length - 1]); } }
    else if (m < cur) { while (S.P.length > m && S.P.length > Math.max(2, S.deg + 1)) S.P.splice(Math.floor(S.P.length / 2), 1); }
    changed();
  }
  function clampPt(q) { q.x = Math.max(-1.08, Math.min(1.08, q.x)); q.y = Math.max(-1.08, Math.min(1.08, q.y)); }
  function scatter(m) {
    const out = [];
    for (let i = 0; i < m; i++) {
      const t = i / (m - 1);
      out.push({ x: -0.95 + 1.9 * t + (Math.random() - 0.5) * 0.18, y: (Math.random() * 2 - 1) * 0.85 });
    }
    out.forEach(clampPt); return out;
  }

  // ---------- pointer ----------
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE_W, F = frame(BASE_W, BASE_H);
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { x: F.invX(px), y: F.invY(py), px, py };
  }
  function pickPt(p) {
    const F = frame(BASE_W, BASE_H); let best = -1, bd = 1e9;
    for (let i = 0; i < S.P.length; i++) { const d = Math.hypot(F.X(S.P[i].x) - F.X(p.x), F.Y(S.P[i].y) - F.Y(p.y)); if (d < bd) { bd = d; best = i; } }
    return bd < 22 ? best : -1;
  }
  function startDrag(e) { const p = pos(e); const i = pickPt(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; moveDrag(e); } e.preventDefault(); }
  function moveDrag(e) {
    if (S.drag < 0) return;
    const p = pos(e); S.P[S.drag].x = p.x; S.P[S.drag].y = p.y; clampPt(S.P[S.drag]);
    save(); draw(); e.preventDefault();
  }
  function endDrag() { if (S.drag >= 0) { S.drag = -1; cv.style.cursor = 'grab'; announce(); draw(); } }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setSweep(!S.sweep); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); setDeg(S.deg >= 3 ? 1 : S.deg + 1); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); $('basis-btn').click(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); S._showScaffold = true; S.u = Math.max(0, S.u - 0.01); syncLabels(); draw(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S._showScaffold = true; S.u = Math.min(1, S.u + 0.01); syncLabels(); draw(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); if (S.P.length < 9) setPtCount(S.P.length + 1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); if (S.P.length > 4) setPtCount(S.P.length - 1); }
  });

  // ---------- animation ----------
  function tick() {
    if (S.sweep && !RM.matches) {
      S.u += 0.004; if (S.u >= 1) S.u = 0;
      syncLabels(); draw();
    }
    requestAnimationFrame(tick);
  }

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) setSweep(false); draw(); });
  window.addEventListener('resize', draw);

  function announce() {
    if (!live) return;
    live.textContent = degWord(S._p) + ' from ' + S.P.length + ' control points on a clamped uniform knot vector. ' +
      'The curve runs near the control polygon, touching only the two clamped ends; each control point governs only the ' +
      (S._p + 1) + ' spans its basis function covers, so moving one stirs only the nearby curve.';
  }

  // ---------- opening state ----------
  const stored = load();
  if (Array.isArray(stored.P) && stored.P.length >= 4) S.P = stored.P.map((q) => ({ x: +q.x, y: +q.y }));
  else S.P = [{ x: -0.95, y: -0.2 }, { x: -0.6, y: 0.7 }, { x: -0.2, y: -0.75 }, { x: 0.2, y: 0.8 }, { x: 0.55, y: -0.6 }, { x: 0.8, y: 0.5 }, { x: 0.98, y: -0.1 }];
  if (stored.deg === 1 || stored.deg === 2 || stored.deg === 3) S.deg = stored.deg;
  if (typeof stored.u === 'number') S.u = Math.max(0, Math.min(1, stored.u));
  if (typeof stored.showBasis === 'boolean') S.showBasis = stored.showBasis;
  buildKnots(); syncLabels(); updateReading(); announce(); draw();
  requestAnimationFrame(tick);
})();
