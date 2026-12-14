/* Near — the locality a space-filling curve keeps, measured rather than asserted.
 *
 * Take a contiguous stretch [lo, hi] of positions along the thread and ask where those cells land in the
 * square. For three orderings — Hilbert, Z-order (Morton, bit-interleaved), and a row-by-row snake scan —
 * we compute the real set of cells the window covers and read two honest numbers off it:
 *
 *   • PIECES   — its connected components under 4-adjacency. Hilbert and the snake are each a single path,
 *                so their windows are always one piece; Morton jumps across the field at every
 *                power-of-two boundary, so its window shatters into many.
 *   • SPAN     — its bounding box's widest side measured against an ideal √L × √L square patch (span 1).
 *                Hilbert stays near a compact square; the snake is forced to span the full width, so a
 *                short window becomes a wide, thin stripe (large span); Morton's box runs large as well.
 *
 * None of this is hand-waved: index→cell is the exact map for each ordering, and the components and box
 * are computed on the covered set. The lesson is the one that makes space-filling curves worth having —
 * near along the one-dimensional thread means near in the two-dimensional field, for Hilbert best of all. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    order: 5,          // side = 2^order
    kind: 'hilbert',   // 'hilbert' | 'morton' | 'row'
    center: 0.5,       // window centre along the thread, 0..1
    width: 0.06,       // window width as a fraction of the thread
    drag: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'meander-near';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ order: S.order, kind: S.kind, center: S.center, width: S.width })); } catch (_) {} };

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

  // ---- the three index -> cell maps (exact) ----
  function d2xy_hilbert(n, d) {
    let rx, ry, t = d, x = 0, y = 0;
    for (let s = 1; s < n; s <<= 1) {
      rx = 1 & (t >> 1);
      ry = 1 & (t ^ rx);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; }
      x += s * rx; y += s * ry;
      t >>= 2;
    }
    return [x, y];
  }
  function d2xy_morton(order, d) {
    let x = 0, y = 0;
    for (let i = 0; i < order; i++) { x |= ((d >> (2 * i)) & 1) << i; y |= ((d >> (2 * i + 1)) & 1) << i; }
    return [x, y];
  }
  function d2xy_row(n, d) {            // boustrophedon snake
    const y = Math.floor(d / n), xx = d % n;
    return [(y % 2 === 0) ? xx : (n - 1 - xx), y];
  }
  function cellAt(d) {
    if (S.kind === 'hilbert') return d2xy_hilbert(N, d);
    if (S.kind === 'morton') return d2xy_morton(S.order, d);
    return d2xy_row(N, d);
  }

  let N = 1, NN = 1, path = [];
  function buildPath() {
    N = 1 << S.order; NN = N * N;
    path = new Array(NN);
    for (let d = 0; d < NN; d++) path[d] = cellAt(d);
  }
  buildPath();

  // ---- the window, and what it covers ----
  function windowRange() {
    const len = Math.max(1, Math.round(S.width * NN));
    let lo = Math.round(S.center * NN - len / 2);
    lo = Math.max(0, Math.min(NN - len, lo));
    return { lo, hi: lo + len - 1, len };
  }
  function covered(lo, hi) {
    // mark covered cells, find bounding box
    const mark = new Uint8Array(NN);
    let minx = N, miny = N, maxx = -1, maxy = -1;
    for (let d = lo; d <= hi; d++) { const [x, y] = path[d]; mark[y * N + x] = 1; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    // connected components (4-adjacency) by flood fill over marked cells
    const seen = new Uint8Array(NN); let pieces = 0; const stack = [];
    for (let d = lo; d <= hi; d++) {
      const [sx, sy] = path[d], si = sy * N + sx;
      if (seen[si]) continue;
      pieces++; stack.length = 0; stack.push(si); seen[si] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % N, y = (i - x) / N;
        if (x > 0 && mark[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
        if (x < N - 1 && mark[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
        if (y > 0 && mark[i - N] && !seen[i - N]) { seen[i - N] = 1; stack.push(i - N); }
        if (y < N - 1 && mark[i + N] && !seen[i + N]) { seen[i + N] = 1; stack.push(i + N); }
      }
    }
    const bw = maxx - minx + 1, bh = maxy - miny + 1;
    return { mark, pieces, minx, miny, bw, bh, boxArea: bw * bh };
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const pad = Math.max(16, w * 0.045);
    const stripH = Math.max(14, w * 0.05);
    const gap = 12;
    const s = w - 2 * pad - stripH - gap;          // the square field side
    const ox = pad, oy = pad;
    const cell = s / N;
    const CX = (x) => ox + x * cell;
    const CY = (y) => oy + (N - 1 - y) * cell;      // y up

    const { lo, hi, len } = windowRange();
    const cov = covered(lo, hi);

    // field border
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, s, s);

    // grid (faint) when coarse enough
    if (N <= 32) {
      ctx.strokeStyle = withA(C.lath, 0.08); ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 1; i < N; i++) { ctx.moveTo(ox + i * cell, oy); ctx.lineTo(ox + i * cell, oy + s); ctx.moveTo(ox, oy + i * cell); ctx.lineTo(ox + s, oy + i * cell); }
      ctx.stroke();
    }

    // the whole thread, faint
    ctx.strokeStyle = withA(C.curve, N > 32 ? 0.14 : 0.2); ctx.lineWidth = Math.max(0.6, cell * 0.12);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let d = 0; d < NN; d++) { const [x, y] = path[d]; const px = CX(x) + cell / 2, py = CY(y) + cell / 2; d ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();

    // covered cells — green if one piece, oxblood-tinted if shattered
    const one = cov.pieces === 1;
    ctx.fillStyle = withA(one ? C.keep : C.dead, 0.26);
    for (let y = cov.miny; y < cov.miny + cov.bh; y++) for (let x = cov.minx; x < cov.minx + cov.bw; x++) {
      if (cov.mark[y * N + x]) ctx.fillRect(CX(x), CY(y), cell, cell);
    }

    // the covered thread, heavy amber
    ctx.strokeStyle = withA(C.drift, 0.95); ctx.lineWidth = Math.max(1.2, cell * 0.34);
    ctx.beginPath();
    for (let d = lo; d <= hi; d++) { const [x, y] = path[d]; const px = CX(x) + cell / 2, py = CY(y) + cell / 2; d === lo ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
    ctx.stroke();

    // bounding box of the covered patch
    ctx.strokeStyle = withA(one ? C.keep : C.dead, 0.9); ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
    ctx.strokeRect(CX(cov.minx), CY(cov.miny + cov.bh - 1), cov.bw * cell, cov.bh * cell);
    ctx.setLineDash([]);

    // the 1D thread strip along the bottom — the window as a contiguous segment of the whole line
    const sy0 = oy + s + gap, sx0 = ox, sw = s;
    ctx.fillStyle = withA(C.lath, 0.14); ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    roundRect(ctx, sx0, sy0, sw, stripH, 4); ctx.fill(); ctx.stroke();
    const wx = sx0 + (lo / NN) * sw, ww = Math.max(3, (len / NN) * sw);
    ctx.fillStyle = withA(C.drift, 0.85); roundRect(ctx, wx, sy0, ww, stripH, 3); ctx.fill();
    // end caps: start (green) and end (terracotta)
    ctx.fillStyle = C.keep; ctx.beginPath(); ctx.arc(sx0 + 2.5, sy0 + stripH / 2, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = C.pin; ctx.beginPath(); ctx.arc(sx0 + sw - 2.5, sy0 + stripH / 2, 2.6, 0, TAU); ctx.fill();

    updateReading(cov, len);
    setVerdict(cov, len);
  }
  function roundRect(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---- readings ----
  // span = the patch's widest side measured against an ideal square patch of the same cell count.
  // A perfectly compact window of L cells is a √L × √L square (span 1); a full-width stripe runs much wider.
  function spanOf(cov, len) { const ideal = Math.max(1, Math.round(Math.sqrt(len))); return Math.max(cov.bw, cov.bh) / ideal; }

  function updateReading(cov, len) {
    $('r-kind').textContent = S.kind === 'hilbert' ? 'Hilbert' : S.kind === 'morton' ? 'Z-order' : 'row snake';
    $('r-window').textContent = len.toLocaleString() + ' / ' + NN.toLocaleString() + ' cells';
    const pEl = $('r-pieces');
    pEl.textContent = cov.pieces === 1 ? '1 (whole)' : cov.pieces.toLocaleString() + ' pieces';
    pEl.className = 'v ' + (cov.pieces === 1 ? 'ok' : 'bad');
    $('r-box').textContent = cov.bw + ' × ' + cov.bh + ' cells';
    const span = spanOf(cov, len);
    const spEl = $('r-spread');
    spEl.textContent = span.toFixed(1) + '× ideal';
    spEl.className = 'v ' + (span <= 2.3 ? 'ok' : span >= 3.3 ? 'bad' : '');
    // compactness meter: ideal square side ÷ the patch's widest side, 1 = perfectly square
    const comp = Math.max(0, Math.min(1, 1 / span));
    $('comp-bar').style.width = (comp * 100).toFixed(1) + '%';
    $('comp-val').textContent = (comp * 100).toFixed(0) + '% of square';
  }
  function setVerdict(cov, len) {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    const span = spanOf(cov, len);
    let t;
    if (cov.pieces > 1) { vEl.classList.add('v-line'); t = cov.pieces.toLocaleString() + ' scattered pieces'; }
    else if (span <= 2.3) { vEl.classList.add('v-named'); t = 'One compact patch'; }
    else { vEl.classList.add('v-open'); t = 'One piece, but a thin stripe'; }
    $('verdict-text').textContent = t;
    $('verdict-sub').textContent = (S.kind === 'hilbert' ? 'Hilbert' : S.kind === 'morton' ? 'Z-order' : 'row snake');
  }

  // ---- controls ----
  const orderEl = $('order'), widthEl = $('width');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('order-v').textContent = S.order; orderEl.value = S.order; fillSlider(orderEl, S.order, 4, 6);
    $('width-v').textContent = (S.width * 100).toFixed(0) + '%'; widthEl.value = Math.round(S.width * 100); fillSlider(widthEl, S.width * 100, 1, 25);
    document.querySelectorAll('#kind button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.kind ? 'true' : 'false'));
  }

  orderEl.addEventListener('input', () => { S.order = Math.max(4, Math.min(6, +orderEl.value)); buildPath(); syncLabels(); save(); needDraw = true; announce(); });
  widthEl.addEventListener('input', () => { S.width = Math.max(0.01, Math.min(0.25, +widthEl.value / 100)); syncLabels(); save(); needDraw = true; });
  document.querySelectorAll('#kind button').forEach((b) => b.addEventListener('click', () => { S.kind = b.dataset.v; buildPath(); syncLabels(); save(); needDraw = true; announce(); }));

  // ---- drag the window centre along the thread ----
  function centerAt(e) {
    const rect = cv.getBoundingClientRect();
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / rect.width;
    return Math.max(0, Math.min(1, px));
  }
  function startDrag(e) { S.drag = true; S.center = centerAt(e); needDraw = true; e.preventDefault(); }
  function moveDrag(e) { if (!S.drag) return; S.center = centerAt(e); needDraw = true; e.preventDefault(); }
  function endDrag() { if (!S.drag) return; S.drag = false; save(); announce(); }
  cv.style.cursor = 'ew-resize';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); S.center = Math.max(0, S.center - (e.shiftKey ? 0.05 : 0.01)); save(); needDraw = true; }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S.center = Math.min(1, S.center + (e.shiftKey ? 0.05 : 0.01)); save(); needDraw = true; }
    else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); S.kind = 'hilbert'; buildPath(); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); S.kind = 'morton'; buildPath(); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'x' || e.key === 'X') { e.preventDefault(); S.kind = 'row'; buildPath(); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); S.width = Math.min(0.25, S.width + 0.01); syncLabels(); save(); needDraw = true; }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.width = Math.max(0.01, S.width - 0.01); syncLabels(); save(); needDraw = true; }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    const { lo, hi, len } = windowRange(); const cov = covered(lo, hi);
    const name = S.kind === 'hilbert' ? 'the Hilbert curve' : S.kind === 'morton' ? 'the Z-order curve' : 'a row-by-row snake';
    live.textContent = 'Under ' + name + ', a window of ' + len + ' cells along the thread covers a patch in ' + cov.pieces + (cov.pieces === 1 ? ' piece' : ' pieces') + ', bounding box ' + cov.bw + ' by ' + cov.bh + ' cells.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  const stored = load();
  if (typeof stored.order === 'number' && stored.order >= 4 && stored.order <= 6) S.order = stored.order;
  if (stored.kind === 'hilbert' || stored.kind === 'morton' || stored.kind === 'row') S.kind = stored.kind;
  if (typeof stored.center === 'number') S.center = Math.max(0, Math.min(1, stored.center));
  if (typeof stored.width === 'number') S.width = Math.max(0.01, Math.min(0.25, stored.width));
  buildPath(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
