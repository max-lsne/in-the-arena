# Loft

**Three small pages, made the same morning, for one idea: the **fair curve got by cutting corners**, and the
three faces of the **Bézier** — the curve a type designer, a car-body engineer and a shipwright all draw the
same way. To *loft* is the oldest of the trades here: on the floor of a ship's **mould loft** the lines of the
hull were drawn out full size, each one faired with a long flexible **batten** sprung through nailed points
before a single timber was cut — the same bent strip that, shrunk to a drawing board and held by lead
**ducks**, became the [spline](../2026-12-01-spline/). But a batten threads *through* its points, and a Bézier
does not: you set a few **control points**, join them into a crooked polygon, and then **cut the corners** —
mark a fraction of the way along every leg, join those marks into a shorter polygon, cut again, and keep going
until one point is left. That point rides the curve, and sweeping the fraction draws the whole of it. It is
**de Casteljau's** corner-cutting, and it is the curve every vector-drawing program, every font, every car
panel is actually made of. One fair curve; a polygon cut down, a hull it cannot leave, two pieces welded into
a run. Each page is that same curve from a different side, and the three of them are the one construction a
draughtsman reaches for whenever a shape must be *steered* rather than *threaded*.**

The surprise is how little arithmetic it takes. There is no formula being plotted — no sines, no solving, not
even a power raised. There is one operation: take two points and stand a fraction of the way between them, the
**weighted average** `(1−t)·P + t·Q`. Do it to every leg of the polygon and you have a shorter polygon; do it
to that one and you have a shorter one still; `n` rounds and a single point survives, sitting exactly on the
degree-`n` Bézier. Because every step is an average — a point *between* the points it came from — the curve can
never escape the **convex hull** of its control points, and it starts and ends dead on the first and last of
them. The [corner](./corner/) page cuts the corners and watches the point fall out; the [hull](./hull/) page
cages the curve in its polygon and splits it to render it; the [join](./join/) page welds two pieces into one
smooth run and asks how smooth a join can be made to hold.

## The one idea, three roads

A **Bézier curve** is the curve a control polygon folds down to under repeated corner-cutting. The three pages
are the three things everyone who uses one needs to know about it.

- **Cut the corners.** Average along every leg at fraction `t`, then along the shorter polygon, down to one
  point on the curve. Sweep `t` and the point draws the Bézier. No formula, only the average, `n` deep. This
  is **de Casteljau**. ([corner](./corner/))
- **Cage it in the hull.** Every point of the curve is an average of the control points, so the curve lies
  inside their **convex hull** and never bulges past it. Split the curve at `t` — the same corner-cutting
  gives the control points of the two halves — and splitting over and over flattens the polygon onto the
  curve: how a Bézier is drawn on a screen. ([hull](./hull/))
- **Weld two into one.** A single Bézier of high degree is stiff to steer, so real curves are **chains** of
  low-degree pieces. At the weld the pieces can be made to meet in position, in direction, or in curvature —
  `C⁰`, `G¹`, `C¹`, `C²` — and the join holds only as smooth as the handles are set. ([join](./join/))

Read left to right it is the life of the curve: born from a polygon, boxed by that polygon, then strung with
others of its kind into the long fair runs a hull or a letterform is really drawn from.

## The three

- **[Corner](./corner/)** — *the curve built.* A control polygon, and **de Casteljau's** corner-cutting that
  folds it down: at parameter `t`, a fraction along every leg, the shorter polygon cut again, a whole pyramid
  of averages collapsing to the one point that rides the curve. Drag the control points; change the degree
  from a straight line up to a quintic; slide or play `t` to sweep the point along and trail the Bézier behind
  it. The last leg left standing is the tangent — the direction handed over for free.

- **[Hull](./hull/)** — *the curve caged.* The **convex hull** of the control points, drawn as the box the
  curve can never leave, because every point of it is an average and an average stays between. Split the curve
  at `t` and de Casteljau hands you both halves' control polygons; subdivide again and again and the chain of
  little polygons presses down onto the curve — **rendering by flattening**, the reading reporting the gap
  closing toward zero. The hull is why a Bézier is quick to clip, cull and draw.

- **[Join](./join/)** — *the curve welded.* Two cubic Bézier pieces sharing an end point, and the question of
  how smoothly they can be made to meet. Pull the handles and watch the verdict climb: a **corner** where they
  only touch, a **tangent** join where the handles line up in direction, a **smooth** `C¹` join where they
  match in length too, the **fair** `C²` the eye stops noticing. This is the knot a font path, a motion curve
  and a B-spline are all built from.

## Why they rhyme

The through-the-points curves of the autumn and this one are two answers to one question — *how do you fix a
curve with a handful of numbers?* The [spline](../2026-12-01-spline/) answers **thread the points**: the curve
passes through your data and pays for it with *globality*, every point faintly felt everywhere. The Bézier
answers **steer toward them**: the curve passes through only its ends and merely leans toward the rest, and
pays with giving up interpolation — but buys a curve you can push around by its handles, locally, which is why
it, not the interpolating spline, is what sits under every drawing tool. The [join](./join/) page is where the
two meet again: chain Bézier pieces with matched handles and you have rebuilt a spline, one weld at a time —
a B-spline *is* a string of Béziers, and de Boor's averaging *is* de Casteljau's, run on a knot vector.

## What this is *not*

De Casteljau is not the fastest way to evaluate a Bézier — the Bernstein polynomial, or a change to power
basis, evaluates faster — but it is the most *stable*, and the only one that also hands you the subdivision
and the tangent as it goes, which is why it is the one a renderer actually runs. A Bézier is not an
interpolating curve: it does **not** pass through its inner control points, and anyone who wants it to is
reaching for a spline instead. Nor is a single Bézier the whole story — raise the degree to thread more points
and it grows stiff and wanders, the same affliction (Runge's) that broke the one-polynomial interpolant; the
cure is the same, low degree in **pieces**, which is the [join](./join/) page and the reason CAD and type are
built from chained cubics, never one tall curve. And corner-cutting is exact arithmetic, not the physical
relaxation of a batten — the batten gave us the spline; the Bézier is what you draw when you would rather hold
the handles than sprinkle the ducks.

## What's here

Three folders, each a self-contained page — one HTML file, one stylesheet, one script, no build and no network
once it has loaded. Each draws the curve the honest way its page is about: the [corner](./corner/) by running
**de Casteljau's** recursion itself, redrawing the whole pyramid of averages at the live `t` rather than
plotting a polynomial; the [hull](./hull/) by taking the real **convex hull** of the control points and by
**subdividing** the curve through the same recursion, measuring the flattened polygon's gap to the curve; the
[join](./join/) by holding two Bézier pieces and reading the actual position, direction and curvature match at
the weld. Each names what it finds — the degree, the straight-line degenerate case, the hull containment, the
order of continuity at the join — and lets one number carry the figure through its family. Each keeps its
settings in `localStorage`, reads itself to a screen reader through a live status line, holds still under
`prefers-reduced-motion` (the curve drawn whole, the construction shown static and stepped by the keyboard
rather than swept), and works from the keyboard. Open any `index.html` in a browser.

*One of a series — a page a day, each built on one old working word and the discipline hidden inside it. Some
mornings, three. 2026-12-08. A polygon's corners cut down to a fair curve, the hull that curve can never
leave, and the weld that strings two of them into one smooth run.*
