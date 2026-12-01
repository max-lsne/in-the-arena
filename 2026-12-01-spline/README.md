# Spline

**Three small pages, made the same morning, for one idea: the **smooth curve through a scatter of points**,
and the three ways the word *spline* has meant it. First it was a **thing** — a thin lath of wood or steel a
draughtsman bent through pins to draw a fair line on a drawing board, held down by lead weights called
*ducks*. Let that strip relax and it settles, with no arithmetic at all, into the shape that spends the least
**bending energy**: of every curve through the pinned points, the smoothest. Work out what that shape *is*
and it is a **piecewise cubic** — third-degree between each pair of points, joined so value, slope and
curvature all run on unbroken — which is the second meaning, the **cubic spline** of numerical analysis, got
not by bending a strip but by solving a small **tridiagonal system** for the curvatures and reading the
cubics off. And there is a third route that never threads the points at all: hand the curve a **control
polygon** and build it from **local basis bumps**, each control point nudging only its own stretch — the
**B-spline**, *basis spline*, evaluated by **de Boor's** repeated averaging. One curve; a bent lath, a solved
system, a blended polygon. Each page is that same smoothness, reached a different way, and the three of them
are the same fairness a shipwright, a numericist and a typeface designer each needed and each found their own
road to.**

The surprise is that the physical object and the arithmetic are the *same* object. The cubic spline is not a
formula someone chose because cubics are convenient; it is **what the strip does**, written down. The strip
minimises bending energy; the minimiser, worked out, is exactly piecewise-cubic and exactly C² — matched in
curvature — and exactly straight past the ends where the strip is free. Every clause of the arithmetic is a
fact about the wood. The [strip](./strip/) page relaxes the real lath and lands on the curve; the
[cubic](./cubic/) page solves for the same curve directly and shows the two lying on top of each other; the
[basis](./basis/) page turns away from interpolation entirely and makes a smooth curve a different way, to
show that *through the points* was a choice, not the only option.

## The one idea, three roads

A **spline** is a smooth curve assembled from low-degree polynomial pieces, joined with enough continuity that
no join shows. The three pages are the three classic ways to get one.

- **Bend a strip.** A thin elastic lath, pinned at points, relaxes to minimum bending energy. No formula is
  used; the shape is *found* by letting the energy fall. ([strip](./strip/))
- **Solve for the pieces.** Demand piecewise cubics that match in value, slope and curvature at every point,
  and the unknown curvatures fall out of one **tridiagonal** system. The answer is the strip's shape, exactly.
  ([cubic](./cubic/))
- **Blend a polygon.** Give up passing *through* the points; instead weight a control polygon by **basis
  functions** that are each nonzero on only a few spans, so every control point has **local** reach. The
  **B-spline**, built by **de Boor**. ([basis](./basis/))

Read left to right it is a story of abstraction: a physical strip, then the equations it obeys, then a way to
keep the smoothness while trading interpolation for **local control** — the move that made splines the
workhorse of type design, CAD and animation, where you want to tug one handle and disturb only what is near it.

## The three

- **[Strip](./strip/)** — *the lath, relaxed.* A flexible strip pinned by ducks, modelled as a chain of
  nodes and nudged downhill in bending energy until it can fall no further. It settles into the **natural
  cubic spline** — drawn here by honest relaxation, node by node, never from the curve's own formula, with a
  dashed cubic laid over it to show where it is heading. Two ducks and the least-bending curve is a straight
  line; add ducks and watch the strip find the smoothest way through them all. The physical root of the word.

- **[Cubic](./cubic/)** — *the strip as arithmetic.* The same curve got directly: between each pair of knots
  a cubic, the unknown second derivatives solved from the **tridiagonal** continuity system by the Thomas
  algorithm, the pieces read off. Drag the knots; toggle **natural** free ends against **clamped** ends with
  chosen slopes; show the second-derivative graph that runs unbroken across every knot — the C² the strip
  cannot help obeying. Lay the relaxed strip over it and they coincide.

- **[Basis](./basis/)** — *the other smoothness.* A curve that does **not** pass through its points. A
  control polygon, a set of **basis bumps** each alive on only a few spans, and the curve their weighted sum
  traces — the **B-spline**, evaluated by **de Boor's** nested averaging. Change the degree from a raw polygon
  to a taut quadratic to a smooth cubic; move one control point and see only its neighbourhood stir. Local
  control, bought by letting go of interpolation.

## Why they rhyme

The through-the-points pages and the control-polygon page are the two halves of one trade. Interpolation gives
you a curve **on** your data and pays with *globality* — in the plain cubic spline, nudging one knot ripples,
faintly, along the whole curve, because the tridiagonal solve couples them all. The B-spline gives up sitting
on the data and buys **locality** — each control point owns a few spans and no more. The strip is firmly on
the interpolating side: it is pinned *through* the ducks, and a tug on one duck shifts the whole lath a little,
exactly as the cubic's coupled system says it must. The basis page is the deliberate opposite, and seeing them
beside each other is seeing the one decision — *through the points, or near them?* — that splits the whole
subject.

This picks the thread up from the autumn's curves. The [cycloid](../2026-11-22-cycloid/) and the
[roulette](../2026-11-30-roulette/) were curves a mechanism *traces*; the [evolute](../2026-11-28-evolute/)
and the [caustic](../2026-11-27-caustic/) were curves a family *leans on*. A spline is a third kind — a curve
you *impose*, the smoothest one answering to constraints you set — and the first of December turns from curves
the world draws to curves we ask for.

## What this is *not*

A spline is not an interpolating polynomial through all the points at once — that single high-degree curve
*oscillates*, worse the more points it must hit (Runge's trouble), which is the disease the piecewise-cubic
spline was invented to cure: low degree on each span, smoothness only at the joins. Nor is the B-spline a
Bézier curve, though it is their near kin — a Bézier is one span with all its control points global to it; a
B-spline chains Bézier-like pieces so control stays **local**, and de Boor is de Casteljau done on a knot
vector. And the strip's energy is the *small-deflection* bending energy, curvature squared; the true elastica,
bent hard, is a richer curve (an elliptic-function affair) — the cubic spline is its gentle limit, which is
all a draughtsman's lath, barely bowed across a drawing, ever needed.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no network
once it has loaded. Each draws the curve by the honest route its page is about: the [strip](./strip/) by
**relaxing** a discretised elastic lath — sweeping each free node to the value that lowers its bending, over
and over, until the strip stops moving — and only then laying a dashed cubic over it as a check; the
[cubic](./cubic/) by **solving** the tridiagonal continuity system with the Thomas algorithm and evaluating
the resulting pieces; the [basis](./basis/) by **de Boor's** recursion on a clamped knot vector, with the
Cox–de Boor basis functions drawn as the bumps they are. Each names what it finds — the natural cubic, the
clamped spline, the straight-line degenerate case, the B-spline of each degree — and lets one number carry the
figure through its family. Each keeps its settings in `localStorage`, reads itself to a screen reader through a
live status line, holds still under `prefers-reduced-motion` (the strip shown already at rest, the curve drawn
whole), and works from the keyboard. Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it. Some
mornings, three. 2026-12-01. A lath bent through points, the cubics it is secretly made of, and the blended
polygon that keeps the smoothness but lets the points go — one fair curve, found three ways.*
