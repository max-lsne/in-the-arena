# Meander

**Three small pages, made the same morning, for one idea: the **space-filling curve** — a single thread
that, folded by the same right-angle rule at every scale, passes once through every cell of a square and
leaves none out. The word is a river's: the *Maiandros* of Phrygia wound so famously that its name became
the Greek for a winding course, and then the name of the *meander* or key fret — a single line turned at
right angles to fill a band. That is exactly the object. A curve is usually one-dimensional and a square
two-dimensional, and you would think no curve could reach every point of the square; Peano showed in 1890
that one can, and the next year **David Hilbert** drew the one everyone now uses — built so that it is the
*same figure at every scale*, four copies of itself in the four quadrants, two of them turned and mirrored
so the four join end to end by three short links. Walk the thread and you have put a line through the
plane; and because the fold keeps near things near, the order in which it visits the cells is not a
curiosity but a tool — the way a database, a texture cache and a mapping service all turn two coordinates
into one number without throwing away which points sit together. One thread; the recursion that folds it,
the locality it keeps, and the short tour it hands back. Each page is that same thread from a different
side, and the three of them are the one figure a numerical analyst, a systems engineer and a cartographer
all reach for when the question is *how do you lay the plane out along a line?***

The surprise is how little it costs, and how much it keeps. There is no sampling, no search: for each
position `d` along the thread a closed-form map reads off the cell it visits, two bits at a time, so the
whole curve of order `k` is `4^k` cells handed back already in order. And the order it imposes is almost
absurdly useful — a stretch of the thread lands as a *compact patch* of the square (not a scattered set of
rows), which is why it indexes space (R-trees, the quad-key of a map tile, Google's S2, the geohash's
cousin); points sorted along it make a short **tour** in near-linear time; and the same
locality is what lets an image be traversed, a mesh be ordered, or a disk be laid out so that things used
together sit together. The [fold](./fold/) page builds the thread order by order and shows the recursion
that folds it; the [near](./near/) page drags a window along the thread and watches the patch it covers
stay whole where a row-scan and a Z-order shatter; the [tour](./tour/) page scatters points and joins them
in thread order into a tour whose real length it measures against the alternatives.

## The one idea, three roads

A **space-filling curve** maps the unit interval onto the unit square continuously and onto — one number
in, one point out, every point reached. At finite resolution it is a single path through every cell of a
`2^k × 2^k` grid. The Hilbert curve is the one whose fold is **self-similar** and whose **locality** is
best: near in `d`, near in the square. The three pages are the three things everyone who uses it needs to
see.

- **Fold the thread.** Four copies of the order-below curve, one per quadrant, two turned and mirrored,
  joined by three links — the same rule at every scale. Built not by hand but by the standard index map
  `d → (x, y)`, so the cells come out in order. This is the **construction**. ([fold](./fold/))
- **Keep things near.** Take a contiguous stretch of the thread and see where it lands in the square: for
  Hilbert, a single compact blob; for a plain row-by-row scan, a pile of disconnected stripes; for the
  Z-order (Morton) curve, something between, with long jumps at every power-of-two boundary. This is the
  **locality**, measured, not asserted. ([near](./near/))
- **Spend the order.** Scatter points on the field, sort them by their position along the thread, and join
  them in that order. The result is a short **tour** — the classic space-filling-curve heuristic — got in
  the time it takes to sort. Measure its length against a row-order tour and the points' own scatter.
  ([tour](./tour/))

Read left to right it is one object turned over: the thread, the property that makes it worth having, and
the use that property is cashed in for — the fold, the nearness it keeps, and the line it draws through a
crowd of points.

## The three

- **[Fold](./fold/)** — *the thread itself.* The **Hilbert curve**, built order by order from four copies
  and three links, by the honest index map (`d2xy`): read each position two bits at a time, rotate the
  frame, and the cell falls out. Step the order 1 → 6 and watch each cell split into four; tint the four
  quadrants to see the recursion on the figure; scrub the thread to read any cell's place in line.

- **[Near](./near/)** — *the locality it keeps.* Drag a **window** along the one-dimensional thread and
  watch the patch of the square it covers. Switch the ordering between **Hilbert**, the **Z-order**
  (Morton, bit-interleaved) and a plain **row scan** (boustrophedon), and read off, honestly, how many
  separate pieces the patch breaks into and how wide its bounding box runs. Hilbert keeps it one blob;
  the row scan tears it into stripes.

- **[Tour](./tour/)** — *the use it earns.* Scatter a crowd of points, sort them by Hilbert index, and
  join them in that order into a **tour**. It is short — the same √n growth as the true optimum, and in
  practice a small constant factor off it — and it costs only a sort. Compare its real Euclidean length
  against the same points joined in row order and in their given scatter, and watch the ratio hold as you
  add points.

## Why they rhyme

The [ambit](../2026-12-10-ambit/) of four mornings ago took a scatter of points and asked *whose ground is
each spot?* — and cut the plane into territories. Meander keeps the scatter but asks the opposite-facing
question: not how to *divide* the plane but how to *order* it — to lay all of it out along a single line so
that a pair of coordinates becomes one number. Where ambit's answer was built from the straight lines
*between* points, meander's is built from a fold that ignores the points entirely and rules the whole field
in advance; the points are then simply *read off* the thread. And the two meet again on the [tour](./tour/)
page: ambit found the shortest network joining its sites hiding inside its weave; meander builds a short
tour joining its points by nothing but the order the thread already imposes — the same wish for a cheap,
short path through a crowd, granted two different ways. The [spline](../2026-12-01-spline/) and
[loft](../2026-12-08-loft/) before it fixed a *smooth* line with a handful of numbers; this fixes a
*rough* one — all right angles — with none, and gets dimension two out of dimension one for it.

## What this is *not*

A space-filling curve is **not** drawn by a fractal-looking squiggle for show: it is an honest path through
every cell exactly once, and here every cell is accounted for (the [fold](./fold/) page checks out at every
order — all `4^k` cells visited, each step one cell wide). It is **not** a quadtree or a Z-order curve,
though they are cousins: the Z-order is cheaper to compute (just interleave the bits) but jumps a long way
at every power-of-two boundary, and the [near](./near/) page shows that jump directly. Hilbert's own
locality is **not** perfect either — no mapping of the square onto a line can keep *all* nearness, and the
page measures the gap rather than hiding it. The [tour](./tour/) is **not** claimed optimal: the
space-filling heuristic gives a tour of the right growth rate and, in practice, a small constant factor off
the shortest, computed here as a real Euclidean length and shown beside the alternatives, not against an
exact solver — and it is **not** even guaranteed crossing-free: a few local crossings remain where the
thread doubles back, which a 2-opt pass would remove. And this is the
*discrete* curve at finite order; the continuous, truly plane-filling limit is the fractal it approaches,
another morning's page.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no
network once it has loaded. Each draws the thread the honest way its page is about: the [fold](./fold/) by
running the index map `d2xy` over every position and joining the cells in order; the [near](./near/) by
computing the real cell set a thread-window covers under each ordering and counting its connected pieces
and bounding box; the [tour](./tour/) by sorting the points on their Hilbert index (computed at fine
resolution) and measuring the resulting Euclidean tour against row order and the raw scatter. Each names
what it finds — the order and cell count, the patch's pieces and span, the tour's length and its ratio to
the baselines — and lets one thread carry through its family. Each keeps its settings in `localStorage`,
reads itself to a screen reader through a live status line, holds still under `prefers-reduced-motion`
(the draw completed rather than swept), and works from the keyboard. Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it.
Some mornings, three. 2026-12-14. A single thread folded through every cell of a square, the locality that
fold keeps, and the short tour it draws through a scatter of points.*
