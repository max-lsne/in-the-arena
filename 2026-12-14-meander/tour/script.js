/* Tour — the use a space-filling curve earns: a short tour through a crowd of points, got by nothing but
 * the order the thread already imposes.
 *
 * Scatter n points on the field. Give each the position it would have along the Hilbert thread — map it to
 * a fine 2^order grid cell and run xy2d, the inverse of the construction map — then sort the points by that
 * number and join them in order into a closed tour. Because the thread keeps near points near (the near
 * page measures it), consecutive points in the sort are close in the field, so the tour is short (though
 * not guaranteed crossing-free). This is the classic space-filling-curve heuristic for the TSP:
 * it costs only a sort — O(n log n) — and its tour is provably within a small constant factor of the
 * shortest possible. We don't claim optimality; we compute the real Euclidean length of three tours — the
 * Hilbert sort, a row-by-row snake sort, and the points in the order they were scattered — and show them
 * side by side so the saving can be read, and watched to hold as the crowd grows. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const R = 1 << 10;              // index resolution: a 1024 x 1024 grid, fine enough to separate points

  const S = {
    pts: [],                       // {u,v} in [0,1]^2, in scatter order
    n: 48,
    show: 'hilbert',               // which tour is drawn: 'hilbert' | 'row' | 'scatter'
    thread: false,                 // draw the faint Hilbert backbone
    drag: -1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'meander-tour';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ pts: S.pts, n: S.n, show: S.show, thread: S.thread })); } catch (_) {} };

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

  // ---- the index maps ----
  function xy2d_hilbert(n, x, y) {          // inverse of the fold page's d2xy
    let rx, ry, d = 0;
    for (let s = n >> 1; s > 0; s >>= 1) {
      rx = (x & s) > 0 ? 1 : 0;
      ry = (y & s) > 0 ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const t = x; x = y; y = t; }
    }
    return d;
  }
  const cell = (c) => Math.max(0, Math.min(R - 1, Math.floor(c * R)));
  function hilbertKey(p) { return xy2d_hilbert(R, cell(p.u), cell(p.v)); }
  function rowKey(p) { const y = cell(p.v), x = cell(p.u); return y * R + (y % 2 === 0 ? x : R - 1 - x); }   // snake

  // order the point indices by a key
  function orderBy(keyFn) {
    const idx = S.pts.map((_, i) => i);
    idx.sort((a, b) => keyFn(S.pts[a]) - keyFn(S.pts[b]));
    return idx;
  }
  function tourLen(order) {
    let L = 0;
    for (let k = 0; k < order.length; k++) {
      const a = S.pts[order[k]], b = S.pts[order[(k + 1) % order.length]];
      L += Math.hypot(a.u - b.u, a.v - b.v);
    }
    return L;
  }

  let orders = {}, lens = {};
  function recompute() {
    orders.hilbert = orderBy(hilbertKey);
    orders.row = orderBy(rowKey);
    orders.scatter = S.pts.map((_, i) => i);
    lens.hilbert = tourLen(orders.hilbert);
    lens.row = tourLen(orders.row);
    lens.scatter = tourLen(orders.scatter);
  }

  // ---- the faint Hilbert backbone (low order, for illustration) ----
  function d2xy_hilbert(n, d) {
    let rx, ry, t = d, x = 0, y = 0;
    for (let s = 1; s < n; s <<= 1) { rx = 1 & (t >> 1); ry = 1 & (t ^ rx); if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; } x += s * rx; y += s * ry; t >>= 2; }
    return [x, y];
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const pad = Math.max(18, w * 0.055);
    const s = w - 2 * pad;
    const X = (u) => pad + u * s, Y = (v) => pad + (1 - v) * s;

    // field
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(X(0), Y(1), s, s);

    // faint Hilbert backbone
    if (S.thread) {
      const bo = 5, bn = 1 << bo, bnn = bn * bn;
      ctx.strokeStyle = withA(C.curve, 0.16); ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let d = 0; d < bnn; d++) { const [x, y] = d2xy_hilbert(bn, d); const px = X((x + 0.5) / bn), py = Y((y + 0.5) / bn); d ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    }

    // the shown tour (closed)
    const ord = orders[S.show];
    const col = S.show === 'hilbert' ? C.curve2 : S.show === 'row' ? C.lath : C.dead;
    ctx.strokeStyle = withA(col, 0.9); ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= ord.length; k++) { const p = S.pts[ord[k % ord.length]]; const px = X(p.u), py = Y(p.v); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();

    // points — terracotta; start of the tour ringed green
    for (let i = 0; i < S.pts.length; i++) {
      const p = S.pts[i], on = (i === S.drag);
      ctx.fillStyle = on ? C.pin2 : C.pin;
      ctx.beginPath(); ctx.arc(X(p.u), Y(p.v), on ? 5.4 : 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if (ord.length) {
      const p0 = S.pts[ord[0]];
      ctx.strokeStyle = C.keep; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(p0.u), Y(p0.v), 7, 0, TAU); ctx.stroke();
    }

    updateReading();
    setVerdict();
  }

  // ---- readings ----
  function fmt(L) { return L.toFixed(2); }
  function updateReading() {
    $('r-pts').textContent = S.pts.length;
    $('r-hil').textContent = fmt(lens.hilbert);
    $('r-row').textContent = fmt(lens.row);
    $('r-sca').textContent = fmt(lens.scatter);
    const shown = lens[S.show];
    const ratio = lens.hilbert > 1e-9 ? shown / lens.hilbert : 1;
    const rEl = $('r-ratio');
    rEl.textContent = ratio < 1.001 ? 'shortest' : '+' + ((ratio - 1) * 100).toFixed(0) + '%';
    rEl.className = 'v ' + (ratio < 1.001 ? 'ok' : ratio > 1.4 ? 'bad' : '');
    // meter: Hilbert tour as a fraction of the random-scatter tour (shorter bar = bigger saving)
    const frac = lens.scatter > 1e-9 ? lens.hilbert / lens.scatter : 1;
    $('save-bar').style.width = (Math.min(1, frac) * 100).toFixed(1) + '%';
    $('save-val').textContent = (frac * 100).toFixed(0) + '% of a random tour';
  }
  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    const name = S.show === 'hilbert' ? 'Hilbert' : S.show === 'row' ? 'row-snake' : 'scatter';
    if (S.show === 'hilbert') { vEl.classList.add('v-named'); $('verdict-text').textContent = 'Hilbert tour — length ' + fmt(lens.hilbert); }
    else if (S.show === 'row') { vEl.classList.add('v-open'); $('verdict-text').textContent = 'Row-snake tour — +' + (((lens.row / lens.hilbert) - 1) * 100).toFixed(0) + '% over Hilbert'; }
    else { vEl.classList.add('v-line'); $('verdict-text').textContent = 'As scattered — +' + (((lens.scatter / lens.hilbert) - 1) * 100).toFixed(0) + '% over Hilbert'; }
    $('verdict-sub').textContent = S.pts.length + ' points';
  }

  // ---- controls ----
  const nEl = $('n');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('n-v').textContent = S.pts.length; nEl.value = S.pts.length; fillSlider(nEl, S.pts.length, 4, 200);
    document.querySelectorAll('#show button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.show ? 'true' : 'false'));
    $('thread-btn').setAttribute('aria-pressed', S.thread ? 'true' : 'false');
    $('thread-btn').textContent = S.thread ? 'Hide thread' : 'Show thread';
  }

  function scatter(n) { const d = []; for (let i = 0; i < n; i++) d.push({ u: 0.04 + 0.92 * Math.random(), v: 0.04 + 0.92 * Math.random() }); return d; }
  function setCount(n) {
    n = Math.max(4, Math.min(200, n));
    if (n > S.pts.length) while (S.pts.length < n) S.pts.push({ u: 0.04 + 0.92 * Math.random(), v: 0.04 + 0.92 * Math.random() });
    else S.pts.length = n;
  }

  nEl.addEventListener('input', () => { setCount(+nEl.value); recompute(); syncLabels(); save(); needDraw = true; announce(); });
  document.querySelectorAll('#show button').forEach((b) => b.addEventListener('click', () => { S.show = b.dataset.v; syncLabels(); save(); needDraw = true; }));
  $('thread-btn').addEventListener('click', () => { S.thread = !S.thread; syncLabels(); save(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.pts = scatter(S.pts.length); recompute(); save(); needDraw = true; announce(); });

  // ---- drag points ----
  function pos(e) {
    const rect = cv.getBoundingClientRect(), sc = rect.width / BASE;
    const pad = Math.max(18, BASE * 0.055), s = BASE - 2 * pad;
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / sc;
    const py = ((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / sc;
    return { u: (px - pad) / s, v: 1 - (py - pad) / s };
  }
  function nearest(p) {
    const pad = Math.max(18, BASE * 0.055), s = BASE - 2 * pad; let best = -1, bd = 1e9;
    for (let i = 0; i < S.pts.length; i++) { const dx = (S.pts[i].u - p.u) * s, dy = (S.pts[i].v - p.v) * s; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return bd < 18 * 18 ? best : -1;
  }
  function startDrag(e) { const p = pos(e), i = nearest(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) { if (S.drag < 0) return; const p = pos(e); S.pts[S.drag].u = Math.max(0.01, Math.min(0.99, p.u)); S.pts[S.drag].v = Math.max(0.01, Math.min(0.99, p.v)); recompute(); needDraw = true; e.preventDefault(); }
  function endDrag() { if (S.drag < 0) return; S.drag = -1; cv.style.cursor = 'grab'; save(); }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCount(S.pts.length + (e.shiftKey ? 10 : 1)); recompute(); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCount(S.pts.length - (e.shiftKey ? 10 : 1)); recompute(); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('thread-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); S.show = 'hilbert'; syncLabels(); save(); needDraw = true; }
    else if (e.key === '2') { e.preventDefault(); S.show = 'row'; syncLabels(); save(); needDraw = true; }
    else if (e.key === '3') { e.preventDefault(); S.show = 'scatter'; syncLabels(); save(); needDraw = true; }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const over = ((lens.scatter / lens.hilbert - 1) * 100).toFixed(0);
    live.textContent = S.pts.length + ' points. The Hilbert-sorted tour has length ' + fmt(lens.hilbert) + '; joining the points in the order they were scattered is ' + over + ' percent longer. Sorting on the thread costs only a sort.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (Array.isArray(stored.pts) && stored.pts.length >= 4 && stored.pts.length <= 200) S.pts = stored.pts.map((p) => ({ u: +p.u, v: +p.v }));
  else S.pts = scatter(S.n);
  if (stored.show === 'hilbert' || stored.show === 'row' || stored.show === 'scatter') S.show = stored.show;
  if (typeof stored.thread === 'boolean') S.thread = stored.thread;
  recompute(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
