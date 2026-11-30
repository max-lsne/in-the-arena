# Roulette

**Two small pages, made the same morning, for one idea: a point carried on a curve that **rolls without
slipping** on another curve traces a third curve — a **roulette** — and almost every named curve of the
week is one of them. Roll a circle along a line and a carried point draws a **cycloid**; roll it around the
outside of a circle, an **epicycloid** — the one-cusped **cardioid**, the two-cusped **nephroid**; around
the inside, a **hypocycloid** — the **deltoid**, the **astroid**, and, at a base exactly twice the wheel,
a dead-straight **line**. One engine, one rule — equal arcs meet — and the whole family falls out as the
base and the carried point are moved. That is the first page. The second turns the idea over: it is not
that some special motions happen to be rolling, but that **every** rigid motion in the plane already *is*.
At each instant a moving body is turning about a single point; the track of that point, drawn once in the
fixed plane and once in the moving one, gives **two curves** — the **centrodes** — and the motion is exactly
the one rolling on the other. A rod sliding down two rails proves it in circles: its centrodes are the
**Cardan** pair, a circle rolling inside one twice as wide, and a point of the rod draws an ellipse while
the rod itself wraps the astroid. Rolling is not a trick a few curves know. It is what planar motion is.**

The surprise is the second claim, and how total it is. The first page can read as a catalogue — here is how
to *make* a cycloid, a cardioid, an astroid — and catalogues invite the thought that these are special
constructions, wheels deliberately rolled. The centrode theorem removes the deliberateness. *Where is the
wheel in a rod sliding down a wall?* There is no wheel; and yet the motion is a wheel rolling inside a wheel,
exactly, the two circles only waiting to be drawn. The astroid that the [evolute](../2026-11-28-evolute/)
kept beside an ellipse, that the [epicycle](../2026-11-26-epicycle/) rolled and the
[caustic](../2026-11-27-caustic/) wrapped, turns up here a fifth way — as the shadow a sliding ladder throws
— because all of them are the same rolling, met from different sides.

## The rolling rule, and the curves it makes

A wheel of radius `r` rolls on a base; a point sits a distance `d` from its centre, carried rigidly. The one
law is **no slip** — the arc the wheel turns equals the arc of base it covers — and from it the carried
point's whole path is fixed. With `r` one unit and `R` the base circle's radius in those units:

```
line  (base y = 0):      x = rφ − d·sin φ ,   y = r − d·cos φ
outside a circle R:      x = (R+r)cos ψ − d·cos((R+r)/r · ψ) ,   y = (R+r)sin ψ − d·sin((R+r)/r · ψ)
inside  a circle R:      x = (R−r)cos ψ + d·cos((R−r)/r · ψ) ,   y = (R−r)sin ψ − d·sin((R−r)/r · ψ)
```

Set `d = r` (the point on the rim) and these are the cycloid, the epicycloid, the hypocycloid; move `d` off
the rim and each softens to a *trochoid* — curtate drawn inward, prolate thrown out to loop. The named curves
are just whole-number ratios: `R = 1` outside a cardioid, `R = 2` a nephroid; `R = 3` inside a deltoid,
`R = 4` an astroid; `R = 2` inside, the rim on it, a **straight line**. Nothing is plotted from a curve's own
equation — each is read off the rolling.

## The two

- **[Wheel](./wheel/)** — *the roulette engine.* A circle rolling on a **line** or on a fixed **circle**,
  inside or out, carrying a point you can slide from the hub to past the rim. Pick the base, the ratio of
  base to wheel, and how far out the point sits, and watch it draw the **cycloid** and its curtate and prolate
  kin, the **cardioid** and **nephroid** outside, the **deltoid**, **astroid** and the **Cardan straight line**
  inside — each named as it closes. One construction, every rolled curve of the week in it.

- **[Centrode](./centrode/)** — *the theorem the engine hides.* A **rod** sliding with its ends on two
  **rails**. At each instant it turns about one point, its **instantaneous centre**, found where the
  perpendiculars to the two ends' motions cross; that point's track is a **circle** of the rod's length (the
  **fixed centrode**) and, carried in the rod, a circle of **half** it (the **moving centrode**). The motion
  is the small circle rolling inside the big one — Cardan's pair — so a point of the rod draws an **ellipse**,
  its ends run **straight**, and the rod wraps an **astroid**. Slide it and watch a plain mechanism reveal the
  two wheels it secretly is.

## The one idea

Rolling without slipping is not one mechanism among many; it is the shape of planar motion itself.

- A point carried by a wheel rolling on a curve traces a **roulette**, and the cycloid, cardioid, deltoid,
  astroid and the straight line are all roulettes of a circle on a line or a circle. ([wheel](./wheel/))
- **Every** planar rigid motion is a roulette: its two **centrodes** roll on each other without slipping, and
  the motion is nothing but that roll. ([centrode](./centrode/))

Read forward, you build named curves by rolling a wheel. Read backward, you find the wheel already turning
inside any motion at all. The cardioid on one page and the sliding rod on the other are not two subjects that
rhyme — they are the single fact that motion in the plane is a curve rolling on a curve, shown once by rolling
one on purpose and once by catching one that was rolling all along.

## What this is *not*

A roulette is a curve **traced** by a carried point, which puts it with the week's *tracing* figures and
against its *enveloping* ones. An [epicycle](../2026-11-26-epicycle/) rolls a wheel on a wheel to lay a point
down — that is a roulette, named here as the engine's inside-and-outside cases; a
[cycloid](../2026-11-22-cycloid/) is the line case of the very same engine. A
[linkage](../2026-11-24-linkage/) forces its coupler point along a path with rigid bars — and the centrode
page is exactly how to read *any* such linkage as rolling. Against these stand the envelopes: the
[caustic](../2026-11-27-caustic/) is the curve a family of **rays** leans on, the
[evolute](../2026-11-28-evolute/) the curve a family of **normals** leans on — curves no point traces. The
**astroid** is the hinge between the two worlds, and it appears on both pages here: as a hypocycloid the wheel
*rolls*, and as the *envelope* a sliding rod wraps — one curve, reached once by tracing and once by
enveloping, which is the whole week in miniature. The nearest kin is [cardan](../2026-11-16-cardan/), whose
two-to-one circles are the engine of the straight line on both pages; the roulette is that trick seen whole,
and then seen everywhere.

## What's here

Two folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no network
once it has loaded. Each is drawn by honest rolling: the carried point's path from the no-slip rule and the
rolling parametrisation, never from the curve's own closed form; the astroid on the second page as the real
**envelope** of the rod's lines, found as the meeting of each with its neighbour, landing on the same star the
first page *rolls*. The instantaneous centre is constructed, not assumed — read off where the two ends' motions
are square — and the two centrodes are shown passing through it and tangent there, so the rolling can be seen
and not just asserted. Each names the curve it finds — the cardioid, the deltoid, the astroid, the ellipse,
the straight line — and lets a single number (the base-to-wheel ratio, the carried point's reach, the slide
angle) carry the figure through its family, including the degenerate cases where a curve falls to a line. Each
keeps its settings in `localStorage`, reads itself to a screen reader through a live status line, holds still
under `prefers-reduced-motion` (the curve shown drawn whole, the wheel held at one place), and works from the
keyboard. Open either `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it. Some
mornings, two. 2026-11-30. A point carried by a rolling wheel draws half the curves of the week; and every
motion in the plane, however it is built, is already a wheel rolling on a wheel.*
