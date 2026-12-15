# Stipple

**Three small pages, made the same morning, for one idea: **blue noise** — a scatter of points laid down so
that no two fall too close and none leaves too wide a gap, the even, structureless cloud you get when every
point is placed against all the others. The word is the engraver's: to *stipple* is to build a tone out of
single dots, close-packed for dark and open for light, with no line and no grain to catch the eye — the way a
mezzotint or a banknote carries a smooth grey without a single stroke showing. That is exactly the object a
modern renderer, texture, map or sampler reaches for, under the plainer name *blue noise*: samples that look
like nothing, that carry no pattern of their own into whatever you measure with them. The trouble is that the
obvious way to get a cloud — draw each point independently at random — gives the opposite. Independent draws
**clump**: by chance some pairs land almost on top of each other and leave bald patches between, and that
clumping is *white noise*, flat across all frequencies, including the low ones the eye is most alive to. A
lattice fixes the gaps but trades them for rows and columns the eye reads instantly. Blue noise threads
between the two — a true minimum gap, and no structure — and the surprise is how cheaply it can be had and
how exactly its quality can be named. One cloud; the dart-throw that casts it, the forbidden distance that
defines it, and the tone that spends it.**

The cheap way in is **Bridson's algorithm** (2007): keep a short *active list* of recent points, throw a
handful of candidate darts into the annulus just outside each one, and accept the first that lands clear of
every neighbour — a check made constant-time by a background grid sized so each cell holds at most one point.
The whole cloud falls out in time linear in its size, with a minimum gap guaranteed by construction, not
hoped for. And the quality has a precise signature: the **pair-correlation** g(r), the odds of finding a
second point a distance r from a first relative to pure chance, is **zero** out to the exclusion radius (the
gap), rises to a **bump** just past it (the preferred neighbour distance), and settles to one — a hole at
low frequency and no spikes, which is what *blue* means. White noise's g(r) is a flat one everywhere; a
lattice's is a picket fence of spikes. The [cast](./cast/) page throws the points down three ways and
measures the gap each keeps; the [ring](./ring/) page draws g(r) for all three on one axis; the
[tone](./tone/) page varies the local spacing to reproduce a continuous tone, smooth under blue noise where
white noise blotches.

## The one idea, three roads

**Blue noise** is a point set whose power is concentrated at high frequencies — no low-frequency structure,
no periodic spikes. In the plane it reads as an even scatter with a minimum gap and no visible pattern. The
three pages are the three things everyone who uses it needs to see: how to *make* it, how to *name* it, and
what to *do* with it.

- **Cast the cloud.** Bridson's dart-throw against a background grid, set beside two baselines: white noise
  (independent uniform draws, which clump) and a jittered grid (one point per lattice cell, which patterns).
  The minimum gap is measured, not asserted. This is the **construction**. ([cast](./cast/))
- **Name the evenness.** The pair-correlation g(r), computed by histogramming every pairwise distance and
  normalising by pure chance, with an interior-reference estimator so the field's edge does not bias it.
  Blue noise's hard zero and bump; white noise's flat line; the lattice's spikes. This is the **quality**,
  measured. ([ring](./ring/))
- **Spend the evenness.** Stippling: vary the local spacing so that density tracks a target tone, dark where
  the dots pack and light where they thin. Blue noise reproduces the tone smoothly; white noise, at the same
  count, clumps and leaves voids. The tone error is measured against the target. ([tone](./tone/))

Read left to right it is one object turned over: the cloud, the property that makes it worth having, and the
use that property is cashed in for — the dart-throw, the distance it keeps, and the tone it lays down.

## The three

- **[Cast](./cast/)** — *the cloud itself.* **Bridson's Poisson-disk** sampling, built the honest way: an
  active list, a background grid of cells of side `r/√2`, thirty darts per point into the annulus `[r, 2r]`,
  each accepted only if it lands at least `r` from every neighbour. Set the spacing `r`, show each point's
  forbidden disk, reseed, and read the real nearest-pair distance as a fraction of `r` — near 1 for blue
  noise, near 0 for white. Two baselines share the dial: a jittered lattice and plain uniform noise.

- **[Ring](./ring/)** — *the distance it keeps.* The **pair-correlation function** g(r), the real-space twin
  of the power spectrum, computed exactly from the cloud: for each distance band, how many pairs fall in it
  against how many pure chance would put there. Blue noise draws a **hard zero** out to the gap, a **bump**
  at the preferred distance, then flattens to one; white noise is flat one throughout; the jittered grid
  spikes at the lattice distances. An interior-reference normalisation keeps the field's boundary from
  tilting the curve, and the gap and the bump are read off directly.

- **[Tone](./tone/)** — *the use it earns.* **Adaptive stippling.** Let the spacing vary across the field —
  tight where the target is dark, open where it is light, `r(x) ∝ 1/√density` — and Bridson's rule lays down
  a cloud whose local density tracks the tone with no clumps and no holes. Compare it against white noise
  drawn to the same density by rejection: the same number of dots, the same tone on average, but blotched.
  The tone error — actual density against target, binned and measured — is shown for both.

## Why they rhyme

The [ambit](../2026-12-10-ambit/) of five mornings ago took a scatter of points *as given* and cut the plane
into their territories; the [meander](../2026-12-14-meander/) of yesterday took a scatter *as given* and
threaded it into an order. Stipple asks the question under both: where do the points come from in the first
place? It *chooses* the cloud — and the choice is exactly the one that makes ambit's cells even and meander's
tour short, because a blue-noise set has no clumps for a territory to swell around or a tour to double back
through. The bridge is explicit on the [tone](./tone/) page: pushing a cloud toward *centroidal* evenness is
**Lloyd's relaxation**, which is nothing but ambit's Voronoi diagram run again and again, each point stepping
to the centre of its ward — blue noise and the nearest-point country turning out to be two readings of the
same wish for an even plane. Where [spline](../2026-12-01-spline/) and [loft](../2026-12-08-loft/) fixed a
smooth *line* with a handful of numbers, stipple fixes an even *cloud* with a single one — the spacing `r`.

## What this is *not*

Blue noise is **not** just "random points" — the whole point is that independent randomness is the wrong
answer, and the [cast](./cast/) page shows white noise's clumps and bald patches directly. It is **not** a
jittered grid either: the grid keeps a gap but carries a lattice the eye and the spectrum both catch, and
g(r) on the [ring](./ring/) page spikes for it where blue noise is smooth. Bridson's cloud is **not**
guaranteed perfectly uniform in density at the boundary — darts that would fall outside the field are simply
dropped, which thins the very edge a little; the honest g(r) uses interior reference points so this does not
masquerade as structure. The pair-correlation shown is the **real-space** measure, not the Fourier power
spectrum it mirrors; the two carry the same news (a low-frequency hole, no spikes) and g(r) is the one that
can be computed exactly from a few hundred points without an FFT, which is why it is drawn here. And the
[tone](./tone/) page's adaptive spacing is **not** a true error-diffusion halftone or a weighted
centroidal-Voronoi stipple — those refine further; this is the one-pass dart-throw, honest about the small
density ripples it leaves, measured and shown rather than hidden.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no
network once it has loaded. Each does the honest thing its page is about: the [cast](./cast/) by running
Bridson's algorithm with its real active list and background grid and measuring the resulting minimum gap;
the [ring](./ring/) by histogramming every pairwise distance into g(r) with an interior-reference estimator;
the [tone](./tone/) by varying the exclusion radius with a target field and measuring the density error
against it. Each names what it finds — the gap and the count, the zero and the bump, the tone error — and
lets one cloud carry through its family. Each keeps its settings in `localStorage`, reads itself to a screen
reader through a live status line, holds still under `prefers-reduced-motion` (the cloud drawn whole rather
than thrown one dart at a time), and works from the keyboard. Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it.
Some mornings, three. 2026-12-15. A cloud of points cast so no two fall too close, the forbidden distance
that defines it, and the tone it lays down.*
