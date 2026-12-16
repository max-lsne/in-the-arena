# Hull

**Three small pages, made the same morning, for one idea: the **convex hull** — the smallest convex shape
that holds every point of a scatter, the shell a rubber band snaps to when it is let go around a handful of
pins. The word is the shipwright's and the seedsman's: a *hull* is the outer casing, the shell of a vessel,
the husk a grain is threshed from; *to hull* is to strip that covering off and leave the kernel. That is
exactly the object — the outer covering of a point set — and the verb is exactly what the middle page does to
it. The surprise is how much hangs off so plain a shape, and how little it takes to find. The whole of the
first page rests on a single number: the **orientation test**, the sign of a cross product, which says
whether three points in a row turn left, turn right, or go straight. A convex boundary walked counter-clockwise
turns left at every vertex and never right; finding it is nothing but refusing every turn that goes the other
way. One shell: the boundary **built**, the boundary **peeled** away ring after ring to the robust kernel
beneath, and the boundary **measured** — its longest reach, its narrowest squeeze, its tightest box.**

The hull is the first thing a great many spatial questions reduce to, because the answers all touch the
boundary. The two points *farthest apart* are both hull vertices; the *smallest enclosing box*, the *width*,
the *outline* of a cluster for a map or a lasso — all read off the shell, not the <code>n²</code> pairs
inside. So it is worth building well, and worth knowing what it costs. The [wrap](./wrap/) page builds it two
honest ways and **counts the turn tests** each spends; the [peel](./peel/) page strips it again and again into
**convex layers** and finds, at the core, a centre no minority of outliers can shift; the [caliper](./caliper/) page
rolls a pair of parallel lines around the finished shell and reads the **diameter**, the **width** and the
**minimum-area rectangle** off in one walk.

## The one idea, three roads

The **convex hull** of a finite point set is the boundary of the smallest convex region containing them all —
equivalently, the set of points that are *extreme* in some direction. In the plane it is a convex polygon
whose corners are a subset of the points. The three pages are the three things everyone who uses it needs: how
to *build* it, what *falls out* when you strip it, and what you can *read off* it once you have it.

- **Build the shell.** Gift-wrapping (the Jarvis march, <code>O(n·h)</code>) set beside the sorted scan
  (Andrew's monotone chain, <code>O(n log n)</code>), both resting on the one primitive — the sign of a turn.
  The orientation test is shown at each vertex, green for a left turn kept and oxblood for a right turn
  rejected, and the **turn tests** each method spends are counted, so the <code>n·h</code> against
  <code>n log n</code> trade is measured, not recited. This is the **construction**. ([wrap](./wrap/))
- **Strip the shell.** Convex layers — peel the hull, recurse on what is left, and a point's **depth** is how
  many rings enclose it. The peeled core is a **robust centre**: a contaminating clump of strays lands on the
  outer rings and is peeled away before the core, while the mean is dragged straight toward it — and off to
  infinity the mean follows, the core does not. Depth built from turns alone —
  ordinal, affine-invariant, no distance and no axes. This is the **structure** inside. ([peel](./peel/))
- **Measure the shell.** Rotating calipers — clamp two parallel supporting lines on the hull and roll them
  round. The **diameter** (farthest pair), the **width** (narrowest slab), and the **smallest enclosing
  rectangle** each drop out in one <code>O(h)</code> walk, the last of them exact by Toussaint's theorem that
  the min-area box has a side flush with a hull edge. This is the **use** it is cashed in for.
  ([caliper](./caliper/))

Read left to right it is one shape turned over: the shell made, the kernel found beneath it, and the span
read off it — the turn that builds it, the ring that peels off it, and the gauge that measures it.

## The three

- **[Wrap](./wrap/)** — *the shell built.* Two convex-hull algorithms side by side, both reduced to the
  **orientation test**. **Gift-wrapping** pins the lowest point and swings a ray to the next vertex — the one
  that leaves every other point to its right — one full pass of the set per hull edge, <code>O(n·h)</code>,
  cheap when the hull is small and <code>O(n²)</code> when nearly all points are on it. **The sorted scan**
  sorts by x and walks the lower then the upper chain, popping any vertex that would make a right turn,
  <code>O(n log n)</code> whatever the hull. Set the count, pick the scatter — a disk leaves few on the hull, a
  ring puts nearly all — step or run the wrap, and read which spends fewer **turn tests**.

- **[Peel](./peel/)** — *the shell stripped, to the kernel.* **Convex layers** by onion peeling: take the
  hull, lift it off, recurse. A point's **depth** is the ring count enclosing it, an ordinal, affine-invariant
  centrality that needs no metric. The trimmed peeled core is a **robust location** — add a contaminating
  clump of strays and watch them join the outer rings and tug the **mean** toward the corner while the **deep
  centre** scarcely stirs; the shift of each is measured, and the core's is bounded as the clump recedes. The
  **two-clumps** scatter shows the honest limit: no single point is
  the centre of a two-humped cloud, and peeling is candid that the answer there is a region, not a point.

- **[Caliper](./caliper/)** — *the shell measured.* **Rotating calipers.** Two parallel supporting lines
  clamped on the shell and rolled around it; the antipodal points they touch change only at edge-flush
  moments, so the search over all orientations collapses to <code>h</code> candidates. The **diameter** (the
  farthest pair, both on the hull), the **width** (the narrowest slab, always flush with an edge), and the
  **minimum-area enclosing rectangle** (flush with an edge, by Toussaint) all read off in one walk round the
  ring. A long thin **bar** splits the diameter and the width far apart; the smallest box finds the shell's own
  axes, not the ones it was drawn in.

## Why they rhyme

Five of the last mornings have been one argument about a scatter of points. [Ambit](../2026-12-10-ambit/) cut
the plane into each point's territory; [meander](../2026-12-14-meander/) threaded the points into an order;
[stipple](../2026-12-15-stipple/) asked where an even cloud comes from in the first place. Each took the
*interior* of the data as its subject. Hull turns the set inside out and asks after its **boundary** — the few
points that are extreme, the shell the rest shelter behind. And the boundary turns out to be the cheap road
back to the interior: [peel](./peel/) strips the shell away to recover the robust centre that
[ambit](../2026-12-10-ambit/)'s cells and [stipple](../2026-12-15-stipple/)'s even cloud were both circling,
and the orientation test that builds the hull on [wrap](./wrap/) is the very same signed-area primitive that
decides which side of a Delaunay edge a point falls on, or whether a [meander](../2026-12-14-meander/) tour
crosses itself. Where [spline](../2026-12-01-spline/) and [loft](../2026-12-08-loft/) pinned a smooth *line*
with a handful of numbers, and stipple fixed an even *cloud* with a single spacing, hull fixes the *extent* of
a cloud with one repeated question — which way does it turn?

## What this is *not*

The convex hull is **not** the outline you would trace by eye around a cluster — that is a *concave* or
*alpha* shape, which can dent inward to hug the points; the convex hull never dents, by definition, so a
C-shaped scatter gets a hull that bridges the opening. It is **not** unique in its handling of collinear
points: three in a line on the boundary leave the middle one's fate to a choice, and the [wrap](./wrap/)
page's sorted scan drops it so the hull carries only true corners — a defensible convention, not the only one.
Convex-layer **depth** on [peel](./peel/) is **not** the only data-depth there is — half-space depth and
simplicial depth are close cousins that disagree in the details — and it is **not** perfectly stable: nudging
a point can renumber the depths near a layer boundary, which the page says out loud. The rotating-calipers
measurements on [caliper](./caliper/) are exact for the **diameter**, the **width** and the **minimum-area**
rectangle, but note the min-*area* box is not in general the min-*perimeter* box, and neither is the axis-aligned
one you would get by eye; the smallest box here finds the shell's own orientation. And all of it is the
*planar* hull — the gift-wrap and the scan generalise to 3-D and beyond, but what is drawn here is the 2-D
story, where it can be seen.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no
network once it has loaded. Each does the honest thing its page is about: the [wrap](./wrap/) by running both
hull algorithms with their real orientation tests and **counting** them; the [peel](./peel/) by computing a
true convex hull for every layer and measuring how far a clump of strays drags the mean against the deep centre; the
[caliper](./caliper/) by the edge-flush search the theorems license, checked offline against a brute rotation
sweep. Each names what it finds — the hull size and the tests, the layers and the two shifts, the diameter and
width and box — and lets one shell carry through its family. Each keeps its settings in `localStorage`, reads
itself to a screen reader through a live status line, holds still under `prefers-reduced-motion` (the hull
drawn whole rather than wrapped vertex by vertex), honours `prefers-contrast`, and works from the keyboard.
Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it. Some
mornings, three. 2026-12-16. The smallest convex shell around a scatter — the turn that builds it, the ring
that peels off it, and the gauge that measures it.*
