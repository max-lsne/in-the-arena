# Ward

**Three small pages, made the same morning, for one idea: the **Voronoi diagram** — the way a handful of
**sites** divide the plane into territories, each site keeping the ground that is nearer to it than to any
other. The word is the watchman's and the warden's: a *ward* is a district in someone's keeping, the patch a
thing is set to guard, and *to ward* is to keep and defend it. That is exactly the object — the region a site
owns — and the surprise is how much falls out of so plain a rule as *nearest*. Each ward is walled by the
**perpendicular bisectors** it shares with its neighbours, so it is convex, and the wards tile the plane with
no gap and no overlap. Join two sites whenever their wards share a wall and you get the diagram's twin, the
**Delaunay triangulation** — the mesh whose every triangle holds an **empty circumcircle**, the fattest
triangles the scatter allows. One partition: the wards **drawn** against the mesh dual to them, the wards
**relaxed** until a random cloud spaces itself evenly, and the empty **circle** that defines the whole thing,
with the flip that repairs a mesh into it.**

The Voronoi diagram is the first thing a great many *proximity* questions reduce to, because the answer to
*which is nearest?* is just *whose ward is this?* The nearest-neighbour graph, the Euclidean minimum spanning
tree, the Gabriel graph — all live inside the Delaunay edges; the best spot to drop a new point, far from
every old one, is a Voronoi vertex; the natural mesh for interpolating a scattered field is the Delaunay one.
So it is worth building well, and worth knowing what law holds it together. The [cells](./cells/) page draws
the wards and the mesh together and lights a ward's neighbours on hover; the [relax](./relax/) page walks each
site to its ward's centre over and over until the cloud evens out; the [circles](./circles/) page is nothing
but the **empty circle** — the test that keeps the mesh and the flip that earns it.

## The one idea, three roads

The **Voronoi diagram** of a set of sites assigns to each site the region of the plane closer to it than to
any other. The **Delaunay triangulation** is its straight-line dual — a triangle on every three sites whose
wards meet at a point. The three pages are the three things everyone who uses them needs: how to *see* the
pair, how to *improve* a scatter with them, and the *law* that makes the mesh the one it is.

- **Draw the partition.** The wards built by half-plane clipping — the box cut back by one bisector per other
  site — and the Delaunay mesh built by Bowyer–Watson insertion, both from the one computation. An interior
  site averages **six** neighbours whatever the count, a thing you can watch hold. This is the **object**, both
  faces of it. ([cells](./cells/))
- **Relax the partition.** **Lloyd's algorithm** — move each site to the centroid of its own ward, rebuild the
  wards, repeat. A ragged random cloud settles into a **centroidal** tiling of even, near-hexagonal cells; the
  mean move per step falls monotonically to a fixed point. This is the partition put to **work** — the honest
  road to blue noise. ([relax](./relax/))
- **Earn the mesh.** The **empty-circumcircle** property: a Delaunay triangle's circumcircle holds no other
  site. Where it fails, the shared edge is **illegal**; **flip** it to the other diagonal and the circles
  empty, the smallest angle grows, and a few flips carry any triangulation to the Delaunay one. This is the
  **law**. ([circles](./circles/))

Read left to right it is one partition turned over: the territories seen, the territories evened, and the
single circle that decides the mesh beneath them all.

## The three

- **[Cells](./cells/)** — *the wards drawn, the mesh laid over them.* Every site keeps the ground nearer to it
  than to any rival — a convex **ward**, walled by bisectors — and the wards tile the box. The **Delaunay**
  mesh is the dual: a bar across each shared wall. Set the count and the scatter (uniform, clustered, a
  jittered grid), replay the **Bowyer–Watson** build site by site, and **hover** a ward to light its Delaunay
  **star**, the sites it borders. The reading measures the triangles, the edges, and the mean neighbour count
  — six for an interior site, always.

- **[Relax](./relax/)** — *the wards walked to their centres.* **Lloyd's algorithm**. Compute each ward,
  move its site to the ward's **centroid**, and do it again. A random cloud, uneven and clumped, smooths step
  by step into a **centroidal Voronoi tessellation** — cells of near-equal area and near-hexagonal shape, the
  even spacing [stipple](../2026-12-15-stipple/) called blue noise, reached here by relaxation instead of
  rejection. The **drift** per step is plotted as it falls; the fixed point is where every site already sits
  at its own centre.

- **[Circles](./circles/)** — *the empty circle that defines the mesh.* The **in-circle test**: four sites,
  is the fourth inside the circle through the other three? A Delaunay edge is **legal** when the two triangles
  sharing it keep each other's apex *outside*; where it is **illegal**, **flipping** the edge to the other
  diagonal fixes it, empties both circles and enlarges the smaller angle. Watch a bad triangulation flip its
  way to Delaunay, every circumcircle drawn, and the **minimum angle** climb to the largest it can be.

## Why they rhyme

The last mornings have been one long argument about a scatter of points. [Stipple](../2026-12-15-stipple/)
asked where an **even cloud** comes from; [hull](../2026-12-16-hull/) found the scatter's **boundary**, the
convex shell, by the sign of a turn. Ward turns to the scatter's **interior structure** — not its outline but
its *neighbourhoods*, who borders whom, which is nearest. And it closes a loop: the [relax](./relax/) page
reaches the even blue-noise cloud [stipple](../2026-12-15-stipple/) threw darts for, this time by walking
sites to centres; and the [cells](./cells/) page's Delaunay mesh *is* a convex hull in disguise — lift the
sites to a paraboloid and the Delaunay triangulation is the **lower hull** of the lifted points, built on the
very orientation test [hull](../2026-12-16-hull/wrap/) was made of. Where hull fixed a cloud's *extent* with
one repeated question — which way does it turn? — ward fixes a cloud's *adjacency* with another: whose circle
stays empty?

## What this is *not*

The Voronoi diagram here is the **nearest-point**, Euclidean one — the plainest of a large family. Weight the
sites and you get a **power** (Laguerre) diagram with straight but off-centre walls; use a **farthest-point**
rule and the diagram keeps only the hull vertices; change the metric to **Manhattan** and the walls bend into
steps. None of those is drawn here. The Delaunay triangulation is **not unique** when four or more sites lie on
a common circle — the dual of that degenerate Voronoi vertex can be cut either way, and the [circles](./circles/)
page says so. **Lloyd's relaxation** on [relax](./relax/) converges to a centroidal tessellation but **not
necessarily the global optimum** — it is a gradient descent on the quantisation energy, and it can settle into
a tidy local minimum; it is candid about that. The partition is clipped to a **box**: a true Voronoi diagram
runs to infinity, and the unbounded wards of the hull sites are cut off at the frame, not closed by nature.
And it is the **planar** story — Voronoi and Delaunay generalise to space and beyond, but what is drawn here is
the 2-D case, where it can be seen.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no
network once it has loaded. Each does the honest thing its page is about: the [cells](./cells/) by building a
true Delaunay mesh (Bowyer–Watson) and clipping true wards (half-planes) and **counting** the triangles,
edges and neighbours off them; the [relax](./relax/) by computing real centroids and moving the sites to them,
step after step, with the drift measured as it falls; the [circles](./circles/) by running the real in-circle
test and the real edge flips until the mesh is Delaunay, the **minimum angle** read at each stage. The
triangulation was checked offline against its two defining laws — the empty-circumcircle property and Euler's
count `T = 2n − 2 − h` — across hundreds of random scatters, and the wards against the fact that their areas
sum to the whole box. Each keeps its settings in `localStorage`, reads itself to a screen reader through a
live status line, holds still under `prefers-reduced-motion` (the diagram drawn whole rather than grown site
by site), honours `prefers-contrast`, and works from the keyboard. Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it. Some
mornings, three. 2026-12-18. The territories a scatter of sites divides the plane into — the wall that
divides, the bar that joins, and the empty circle that decides the mesh between them.*
