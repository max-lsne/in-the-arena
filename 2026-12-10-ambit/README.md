# Ambit

**Three small pages, made the same morning, for one idea: the **nearest-point country**. Scatter a
handful of **sites** on a field and ask, of every spot on it, *which site is closest* — the field falls
into one territory per site, the **Voronoi diagram**, and the question answers every problem that begins
*which is nearest*: which post office, which cell tower, which of the scattered ducks a lead weight on the
drawing board is pinning, which rain-gauge speaks for a patch of ground. To draw an *ambit* is the oldest
survey there is — from Latin *ambire*, to go round: you walked the circuit that marked out what a place
commanded, and the boundary fell exactly halfway to the next place's claim. That halfway line is the whole
of it. The border between two sites' territories is the **perpendicular bisector** of the segment between
them — the places torn equally between the two — and because equidistance is a straight line, a territory
is a **convex polygon**, the piece of the plane left when you keep, against every rival at once, the half
that is nearer. One country; its territories, the triangulation that is their dual, and the two laid one
over the other. Each page is that same division from a different side, and the three of them are the one
figure a geographer, a mesh-generator and a nearest-neighbour search all reach for when the question is
*whose ground is this?***

The surprise is how little it costs. There is no sweeping, no testing of pixels for nearness, no formula
for the regions — only straight lines, each the bisector of two points, and the convex cells they fence
off. And the diagram is almost absurdly useful: it holds the answer to *every* nearest-site query at once
(stand anywhere and read off the cell you are in), it carries the **nearest-neighbour graph** and the
**Euclidean minimum spanning tree** inside its dual, it meshes a scatter of points into fat, well-shaped
triangles, and it is what a pile of sand, a stand of trees and a sheet of cooling metal all settle into on
their own. The [ward](./ward/) page builds the territories from their bisectors and relaxes them toward a
honeycomb; the [weave](./weave/) page builds the dual triangulation and shows the empty-circle law it
obeys; the [march](./march/) page lays the two together and reads off the right angle where every border
crosses its tie — and the shortest network hiding in the mesh.

## The one idea, three roads

A **Voronoi diagram** divides the plane into the territory nearest each site. Its straight-line dual, the
**Delaunay triangulation**, joins two sites whenever their territories share a border. The three pages are
the three things everyone who uses either one needs to see.

- **Cut the territories.** For each site keep the half-plane nearer it than each rival; the intersection
  is its convex **ward**. Every border is a perpendicular bisector; every junction is a point equally near
  three sites. Relax the sites to their wards' centres and the scatter settles toward a honeycomb — a
  *centroidal* diagram. This is **Voronoi**. ([ward](./ward/))
- **Weave the dual.** Join two sites when their wards touch and the diagram's dual appears: the **Delaunay
  triangulation**, the one triangulation in which every triangle's **circumcircle is empty** of all other
  sites. That empty-circle law makes its triangles as fat as they can be — it *maximises the smallest
  angle* — which is why meshers prize it. ([weave](./weave/))
- **Lay them together.** A Voronoi vertex is a Delaunay triangle's **circumcentre**; a Voronoi edge is the
  perpendicular bisector of the Delaunay edge it crosses; the two grids meet everywhere at **right
  angles**. And the **minimum spanning tree** — the shortest set of ties that links every site — is a
  subset of the weave, so the cheapest network is already drawn, waiting to be lifted out. ([march](./march/))

Read left to right it is one object turned over: the regions, the mesh that is their shadow, and the
geometry that binds the two — nearest-point country, its road map, and the survey pins that prove they are
the same map seen twice.

## The three

- **[Ward](./ward/)** — *the territory itself.* The **Voronoi diagram**, built not by sampling but by
  **clipping**: start from the field and cut it, rival by rival, against each perpendicular bisector,
  keeping the nearer half — the convex ward that survives. Drag the sites; shade the wards by area to read
  the crowding; hold a ward to see the spokes to its neighbours; and **relax** the scatter with Lloyd's
  algorithm until the territories even out into a honeycomb.

- **[Weave](./weave/)** — *the dual mesh.* The **Delaunay triangulation**, grown point by point
  (Bowyer–Watson): each new site deletes every triangle whose circumcircle it falls inside and the hole is
  re-stitched. Hover a triangle to see its **empty circumcircle**; drag a site and watch the ties **flip**
  to keep every circle empty; read the smallest angle and watch Delaunay hold it as high as any
  triangulation can.

- **[March](./march/)** — *the two laid together.* The Voronoi borders in teal, the Delaunay ties in
  slate, overlaid. Pick a tie and its **dual border** lights up, crossing it at a **right angle** through
  the midpoint; the Voronoi vertices sit on the triangles' **circumcentres**. Lift out the **Euclidean
  minimum spanning tree** — the shortest network joining every site — and watch it hide, whole, inside the
  weave.

## Why they rhyme

The curve work of the last fortnight asked *how do you fix a smooth line with a handful of numbers?* — the
[spline](../2026-12-01-spline/) threaded its points, the [loft](../2026-12-08-loft/)'s Bézier steered
toward them, and both leaned on the **convex hull**, the smallest convex cage a scatter of points can be
held in. Ambit keeps the scatter but drops the curve and asks the plainer question underneath it: *whose
ground is each spot?* The answer is built from the same raw material — points, and the straight lines
halfway between them — and it hands back the hull for free (the sites on the convex hull are exactly the
ones with **unbounded** wards, the territories that run off to the horizon). Where a Bézier's hull was a
*bound* on one curve, here the bisectors between points *are* the figure, and the hull is just its edge.
The loft page cut corners to fair a curve; this one cuts half-planes to fence a territory — the same
instinct, *keep the nearer side and throw the rest away*, run on regions instead of on a single line.

## What this is *not*

A Voronoi diagram is **not** drawn by colouring pixels by their nearest site — that is a picture of it, not
the thing, and it has no vertices, no edges, no dual. Here the wards are real polygons got from real
bisectors, and the weave is a real triangulation, so every reading — a ward's area, a site's neighbours,
the smallest angle, the length of the spanning tree — is *measured off the structure*, not guessed from a
raster. Delaunay is **not** the triangulation of smallest total edge length (that is a harder, different
object); it is the one that makes the *smallest angle as large as possible*, which is a different and more
useful optimum. The empty-circle test here is run honestly against every site, so the mesh shown always
*is* Delaunay, degenerate cocircular cases and all. And the minimum spanning tree is computed on the real
weighted graph, then checked to lie inside the weave — not asserted. This is **planar**: the three-site
junctions of the plane become the sphere-touching **circumcentres** of three dimensions, and the honeycomb
the four-site cells of a foam, but those are another morning's page.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no
network once it has loaded. Each draws its figure the honest way its page is about: the [ward](./ward/) by
**clipping** the field against every bisector (Sutherland–Hodgman) and relaxing the sites to their
centroids (Lloyd); the [weave](./weave/) by **inserting** the sites one at a time and re-triangulating each
circumcircle cavity (Bowyer–Watson), testing emptiness against every site; the [march](./march/) by taking
the triangulation's **circumcentres** for the Voronoi vertices, joining the ones across shared ties, and
running Kruskal on the weave for the spanning tree. Each names what it finds — the ward count, the held
ward's neighbours and share, the triangle and edge counts, the smallest angle, the tree's length, the
right angle at every crossing — and lets one figure carry through its family. Each keeps its settings in
`localStorage`, reads itself to a screen reader through a live status line, holds still under
`prefers-reduced-motion` (the relaxation stepped rather than played), and works from the keyboard. Open any
`index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it.
Some mornings, three. 2026-12-10. A field cut into the territories nearest its sites, the triangulation
that is their dual, and the right angle where every border crosses its tie.*
