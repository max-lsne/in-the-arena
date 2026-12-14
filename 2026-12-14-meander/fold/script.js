/* Fold — the Hilbert curve, built the honest way: by the standard index↔point map run over every cell.
 *
 * A space-filling curve of order k lays a single thread through every cell of a 2^k × 2^k grid, entering
 * each cell once and leaving once, never crossing itself. The Hilbert curve does it so that the thread is
 * the same figure at every scale: the order-k curve is FOUR copies of the order-(k−1) curve — one per
 * quadrant — the first and last rotated and reflected so that the four can be joined end to end by three
 * short links. We don't draw it by hand or by a string-rewriting rule here; we use the closed-form map
 *
 *        d  →  (x, y)        (Wikipedia's d2xy: read the index two bits at a time, rotating the frame)
 *
 * which hands back, for each position d = 0 … 4^k − 1 along the thread, the grid cell it visits. Walk d
 * from 0 upward and the cells come out already in thread order; join their centres and the curve appears.
 * The quadrant tint and the three heavier links are coloured straight off d — which quarter of the range
 * a step lies in, and where it crosses from one quarter to the next — so the recursion is shown, not told. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    order: 3,          // 1..6  (side = 2^order)
    quads: true,       // tint the four quadrant sub-copies and heavy the three joins
    grid: true,        // show the cell grid
    prog: 1,           // 0..1  how much of the thread is drawn
    playing: false,
    scrub: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');

  const KEY = 'meander-fold';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ order: S.order, quads: S.quads, grid: S.grid })); } catch (_) {} };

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
    return { ctx, w, h: w };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---- the honest map: position d along the thread -> grid cell (x,y), 0 <= x,y < n ----
  function d2xy(n, d) {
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

  // build the whole thread for the current order: an array of {x,y} cells in visiting order
  let path = [], N = 1, NN = 1;
  function buildPath() {
    N = 1 << S.order; NN = N * N;
    path = new Array(NN);
    for (let d = 0; d < NN; d++) { const [x, y] = d2xy(N, d); path[d] = { x, y }; }
  }
  buildPath();

  function frame(w) {
    const pad = Math.max(18, w * 0.05);
    const s = w - 2 * pad;
    return {
      X: (u) => pad + u * s,          // u in [0,1]
      Y: (v) => pad + (1 - v) * s,    // v in [0,1], y up
      s, pad,
    };
  }
  // cell (x,y) -> unit-square centre
  const cu = (x) => (x + 0.5) / N;
  const cv_ = (y) => (y + 0.5) / N;

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);

    // field
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(1), F.s, F.s);

    // cell grid
    if (S.grid && N <= 32) {
      ctx.strokeStyle = withA(C.lath, N > 16 ? 0.10 : 0.16); ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < N; i++) {
        const t = i / N;
        ctx.moveTo(F.X(t), F.Y(0)); ctx.lineTo(F.X(t), F.Y(1));
        ctx.moveTo(F.X(0), F.Y(t)); ctx.lineTo(F.X(1), F.Y(t));
      }
      ctx.stroke();
    }

    // quadrant wash — the four order-(k-1) copies the recursion is made of
    const quarter = NN / 4;
    if (S.quads && S.order >= 2) {
      const qc = [C.curve, C.lath, C.pin, C.drift];
      for (let q = 0; q < 4; q++) {
        // bounding box of this quarter's cells, drawn as a faint tile
        let minx = N, miny = N, maxx = -1, maxy = -1;
        for (let d = q * quarter; d < (q + 1) * quarter; d++) { const p = path[d]; if (p.x < minx) minx = p.x; if (p.y < miny) miny = p.y; if (p.x > maxx) maxx = p.x; if (p.y > maxy) maxy = p.y; }
        const x0 = minx / N, x1 = (maxx + 1) / N, y0 = miny / N, y1 = (maxy + 1) / N;
        ctx.fillStyle = withA(qc[q], 0.06);
        ctx.fillRect(F.X(x0), F.Y(y1), (x1 - x0) * F.s, (y1 - y0) * F.s);
      }
    }

    // the thread, up to the drawn fraction
    const drawn = Math.max(1, Math.round(S.prog * NN));
    const lw = Math.max(1.1, Math.min(6, F.s / N * 0.34));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (let d = 1; d < drawn; d++) {
      const a = path[d - 1], b = path[d];
      const q = Math.floor(d / quarter);
      // a "link" step crosses from one top-level quarter to the next
      const isLink = S.quads && S.order >= 2 && Math.floor((d - 1) / quarter) !== Math.floor(d / quarter);
      if (S.quads && S.order >= 2) {
        const qc = [C.curve2, C.lath2, C.pin2, C.drift];
        ctx.strokeStyle = isLink ? withA(C.ink, 0.72) : withA(qc[Math.min(q, 3)], 0.95);
        ctx.lineWidth = isLink ? lw * 1.5 : lw;
      } else {
        ctx.strokeStyle = withA(C.curve2, 0.95); ctx.lineWidth = lw;
      }
      ctx.beginPath();
      ctx.moveTo(F.X(cu(a.x)), F.Y(cv_(a.y)));
      ctx.lineTo(F.X(cu(b.x)), F.Y(cv_(b.y)));
      ctx.stroke();
    }

    // endpoints: entry (bottom-left) and the growing head
    const head = path[Math.min(drawn - 1, NN - 1)], start = path[0];
    const dot = Math.max(2.4, lw * 1.1);
    ctx.fillStyle = C.keep;
    ctx.beginPath(); ctx.arc(F.X(cu(start.x)), F.Y(cv_(start.y)), dot, 0, TAU); ctx.fill();
    if (S.prog < 0.999) {
      ctx.fillStyle = C.pin;
      ctx.beginPath(); ctx.arc(F.X(cu(head.x)), F.Y(cv_(head.y)), dot * 1.15, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.field; ctx.lineWidth = 1.5; ctx.stroke();
    } else {
      const end = path[NN - 1];
      ctx.fillStyle = C.pin;
      ctx.beginPath(); ctx.arc(F.X(cu(end.x)), F.Y(cv_(end.y)), dot, 0, TAU); ctx.fill();
    }

    updateReading(drawn);
    setVerdict();
  }

  // ---- readings ----
  function updateReading(drawn) {
    $('r-order').textContent = S.order;
    $('r-side').textContent = N + ' × ' + N;
    $('r-cells').textContent = NN.toLocaleString();
    // thread length in field-widths: (NN-1) steps each of length 1/N
    const len = (NN - 1) / N;
    $('r-len').textContent = len.toFixed(2) + '×';
    const pct = Math.round(100 * drawn / NN);
    $('build-bar').style.width = pct + '%';
    $('build-val').textContent = drawn.toLocaleString() + ' / ' + NN.toLocaleString();
  }
  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-smooth', 'v-named', 'v-open', 'v-line', 'v-rest');
    if (S.prog < 0.999) { vEl.classList.add('v-open'); $('verdict-text').textContent = 'Order ' + S.order + ' — threading'; }
    else { vEl.classList.add('v-named'); $('verdict-text').textContent = 'Order ' + S.order + ' — ' + NN.toLocaleString() + ' cells, visited once'; }
    $('verdict-sub').textContent = N + ' × ' + N;
  }

  // ---- controls ----
  const orderEl = $('order');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('order-v').textContent = S.order;
    orderEl.value = S.order; fillSlider(orderEl, S.order, 1, 6);
    $('quads-btn').setAttribute('aria-pressed', S.quads ? 'true' : 'false');
    $('quads-btn').textContent = S.quads ? 'Hide quadrants' : 'Show quadrants';
    $('grid-btn').setAttribute('aria-pressed', S.grid ? 'true' : 'false');
    $('grid-btn').textContent = S.grid ? 'Hide grid' : 'Show grid';
  }

  function setOrder(k) {
    k = Math.max(1, Math.min(6, k));
    if (k === S.order) return;
    S.order = k; buildPath(); S.prog = 1; S.playing = false;
  }

  orderEl.addEventListener('input', () => { setOrder(+orderEl.value); syncLabels(); save(); needDraw = true; announce(); });
  $('quads-btn').addEventListener('click', () => { S.quads = !S.quads; syncLabels(); save(); needDraw = true; });
  $('grid-btn').addEventListener('click', () => { S.grid = !S.grid; syncLabels(); save(); needDraw = true; });
  $('play-btn').addEventListener('click', () => play());

  function play() {
    if (RM.matches) { S.prog = 1; S.playing = false; needDraw = true; if (live) live.textContent = 'The order-' + S.order + ' thread, drawn whole: ' + NN + ' cells visited once, end to end.'; return; }
    S.prog = 0; S.playing = true; S.lastT = 0; needDraw = true;
    if (live) live.textContent = 'Drawing the order-' + S.order + ' thread from its start in the corner.';
  }

  // ---- scrub the draw by pointer ----
  function progAt(e) {
    const rect = cv.getBoundingClientRect();
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / rect.width * BASE;
    const F = frame(BASE);
    return Math.max(0, Math.min(1, (px - F.pad) / F.s));
  }
  function startScrub(e) { S.scrub = true; S.playing = false; S.prog = progAt(e); needDraw = true; e.preventDefault(); }
  function moveScrub(e) { if (!S.scrub) return; S.prog = progAt(e); needDraw = true; e.preventDefault(); }
  function endScrub() {
    if (!S.scrub) return; S.scrub = false;
    const d = Math.max(1, Math.round(S.prog * NN));
    const p = path[Math.min(d - 1, NN - 1)];
    if (live) live.textContent = 'Position ' + d + ' of ' + NN + ' along the thread — cell column ' + (p.x + 1) + ', row ' + (p.y + 1) + '.';
  }
  cv.style.cursor = 'ew-resize';
  cv.addEventListener('mousedown', startScrub); window.addEventListener('mousemove', moveScrub); window.addEventListener('mouseup', endScrub);
  cv.addEventListener('touchstart', startScrub, { passive: false }); window.addEventListener('touchmove', moveScrub, { passive: false }); window.addEventListener('touchend', endScrub);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setOrder(S.order + 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setOrder(S.order - 1); syncLabels(); save(); needDraw = true; announce(); }
    else if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); $('quads-btn').click(); }
    else if (e.key === 'g' || e.key === 'G') { e.preventDefault(); $('grid-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); play(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); S.playing = false; S.prog = Math.max(0, S.prog - 1 / NN); needDraw = true; }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S.playing = false; S.prog = Math.min(1, S.prog + 1 / NN); needDraw = true; }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (!live) return;
    live.textContent = 'Order ' + S.order + ': a single thread through all ' + NN + ' cells of a ' + N + ' by ' + N + ' grid, each cell entered and left once, never crossing. It is four copies of the order ' + (S.order - 1) + ' curve, joined by three links.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT) / 1000; S.lastT = t;
      // sweep the whole thread in ~2.4s regardless of order
      S.prog += dt / 2.4;
      if (S.prog >= 1) { S.prog = 1; S.playing = false; S.lastT = 0; if (live) live.textContent = 'The order-' + S.order + ' thread, complete: all ' + NN + ' cells visited once.'; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  const stored = load();
  if (typeof stored.order === 'number' && stored.order >= 1 && stored.order <= 6) S.order = stored.order;
  if (typeof stored.quads === 'boolean') S.quads = stored.quads;
  if (typeof stored.grid === 'boolean') S.grid = stored.grid;
  buildPath();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);
})();
