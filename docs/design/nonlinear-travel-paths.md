# Non-linear travel paths on the map

Status: Draft design for review (BOB-20261130-9YB0TV,
[ADR-0037](../adrs/0037-nonlinear-travel-paths.md), Proposed). No code yet.

## Request

Maciej (30 November 2026): star-to-star travel is normally a straight line, but a
few narrative-important journeys are not:

1. **Curved approach (Book 3).** Icarus and another Bob sneak up on the Others
   along a curved path rather than flying straight in.
2. **Mid-flight course change (Book 4).** Bender and Bob head for one system, then
   turn toward another before arriving.

Neither journey is in the canonical data yet. Icarus and Daedalus appear in
Chapters 3.6, 3.17 and 3.43, all at Epsilon Eridani, and Book 4 is not extracted.
The design therefore fixes the contract first, and the Extractor authors the
fields when the chapters arrive.

## How travel works today

- **Stops.** `projectCharacterTravelHistories` (`src/narrative/model.ts`) makes
  one stop per reader-visible appearance that has an explicit or chapter-default
  `location_id`. Each stop resolves its stellar system from the location ancestry
  at its own moment (`mappedSystemIdFromHistoricalLocations`).
- **Legs.** `characterTravelLegs` joins adjacent stops only when they are
  definitely strictly ordered and lie in two different mapped systems. An
  unmapped or indeterminate stop, including a `transit` location (always an
  unmapped root with `origin_location_id` and `destination_location_id`), breaks
  the route. Repeated endpoint pairs collapse to the newest traversal.
- **Rendering.** `TravelRoutes` / `TravelRouteSegment` (`src/components/MapScene.tsx`)
  draw each leg as three layered straight `Line`s between the systems'
  `render_position`s, with a dashed pulse (or static chevrons when reduced
  motion is on). Routes are non-raycastable and never affect picking, framing or
  measurements (BOB-20260802-9DD2D7).
- **Spoilers.** Stops come only from chapters up to Read through (hard ceiling)
  whose dates are known at the soft ceiling (design principles §2.3–§2.5).

## The coordinate rule

AGENTS.md says unknown book locations remain unmapped and coordinates are never
invented. This design keeps that rule strictly for **data**: no authored field
holds x/y/z, a distance, or an angle. A non-linear path is described with
**qualitative tokens** that refer only to locations that already have catalogue
coordinates. The renderer turns those tokens into a **schematic** curve. That
curve is presentation only, like ADR-0021's qualitative aggregates: it never
becomes a location, a coordinate, a measurement or a camera target, and the UI
calls it approximate.

## Data model (all optional; absent means a straight line as today)

### Curved approach: `route` on the arrival appearance

A leg is keyed by its arrival appearance, so the shape lives there:

```json
{
  "character_id": "character:icarus",
  "role": "lead",
  "location_id": "location:…",
  "route": {
    "shape": "arc",
    "bow": "wide",
    "bow_away_from_location_id": "location:…"
  }
}
```

- `shape`: `"arc"` (one smooth bow) or `"via"` (through `via_location_ids`).
- `bow`: `"slight"` or `"wide"`, a qualitative token the renderer maps to a fixed
  fraction of the chord length.
- `bow_away_from_location_id` or `bow_toward_location_id`: a mapped location that
  sets the side of the bow. It must not be either endpoint.
- `via_location_ids`: ordered mapped locations the path passes, only when the book
  names them. Real stars carry real coordinates, so this invents nothing.

### Mid-flight course change: a `transit` location whose destination changes

The model already has `transit` locations (origin and destination, no
coordinates) and lets a later `location_update` change any property. A course
change is therefore authored with existing fields plus one new update field:

1. Chapter X introduces `location:<journey>` (`kind: "transit"`, origin A,
   destination B), and the characters appear there.
2. Chapter Y updates it with `destination_location_id: C` and a new optional
   `course_change: { "turn": "early" | "midway" | "late" }`, effective at the
   update's date.
3. Chapter Z has an appearance at C with `route: { "transit_location_id": … }`.
   This replaces the straight A→C leg with the course-change path.

The second validation layer checks that the transit origin's system is the
departure system of the leg and that its effective final destination is the
arrival system.

## Spoiler gating

- **Hard ceiling.** Everything comes from chapters up to Read through. Before
  Chapter Y is read, the update does not exist: the map can show at most
  "heading for B". The turn and C are never drawn, at any soft ceiling.
- **Soft ceiling.** Once Y is read, the transit's destination is projected at the
  viewed moment like any other state (ADR-0028 backdated updates, calendar
  precision per [`0026-calendar-precision-narrative-dates.md`](../adrs/0026-calendar-precision-narrative-dates.md)). Before the change date the map shows the heading to B.
  At or after it, the map shows the turn: a faint, abandoned heading toward B
  ending at a schematic turn marker, then the course toward C.
- **In transit.** While the latest stop is the transit location and no arrival
  has been read, the leg is drawn dashed toward the destination as projected at
  the soft ceiling (open decision 3). After the arrival at C is read and dated
  at or before the soft ceiling, the full path is drawn solid.
- **Curved approach.** The arc appears only when its arrival appearance is
  eligible, exactly like today's legs. The bow-side reference must itself be
  eligible at the soft ceiling. Otherwise the leg falls back to a straight line,
  so the curve never hints at an unread place.

## Rendering (React Three Fiber)

- **Geometry.**
  - An arc is a quadratic Bézier. Its control point is the chord midpoint offset
    perpendicular to the chord, in the plane that holds the chord and the
    reference system, by `0.15` (slight) or `0.3` (wide) of the chord length.
    If the reference is collinear with the chord, the offset uses Galactic north.
  - A `via` path is a centripetal Catmull-Rom spline through the mapped points, so
    it never overshoots or forms loops.
  - A course change is two pieces. The first is the abandoned heading from A
    toward B, stopped at the `turn` fraction (0.3, 0.5 or 0.7). The second is a
    Bézier from that turn point to C whose tangent starts along the old heading.
- **Sampling.** Use 32 to 64 points per leg, scaled with screen-space length and
  memoised per leg and world. The same `Line` layers take the sampled points.
  `LineMaterial` dashes follow arc length, so the pulse runs along the curve.
  Chevrons follow the sampled tangent.
- **Visual distinction.**
  - Curves keep the cyan beam, so they read as travel.
  - The abandoned heading is a thin dashed line at about 35% opacity, ending in a
    small hollow turn marker.
  - In-transit legs are dashed with an arrowhead and no pulse.
  - The Travel history row says "approximate path" or "changed course", so the
    information is also available without WebGL.
- **Interaction.** Unchanged: routes stay non-raycastable and outside camera
  framing, hover and measurement.
- **Performance.** There are a handful of legs, each with at most a few hundred
  vertices. Geometry is built once per projection, not per frame.
- **Fallback.** If any endpoint or reference is unmapped, indeterminate or
  ineligible, the route breaks or straightens as it does today, and the list row
  still shows the stop. The test hook `__bobTravelRoutePresentation` gains
  `curvedLegs` and `courseChanges` counts.

## Schema, validation and authoring

- **Schema.** `appearance.route` is a closed object. `shape: "arc"` requires
  `bow` and exactly one side reference. `shape: "via"` requires a non-empty,
  unique `via_location_ids`. `transit_location_id` is allowed alone.
  `course_change` is allowed only on updates of `transit` locations.
- **Semantic checks.**
  - Every reference resolves to a non-transit location with mapped ancestry at the
    arrival moment.
  - No reference equals an endpoint.
  - The transit's origin and final destination match the leg.
  - A `route` on a stop in the same system as the previous stop is an error.
- **Authoring.** The Extractor authors these fields only where the chapter
  explicitly describes a non-direct path or a turn. They are never inferred, and
  they are listed in the chapter's extraction-check summary. There is no book text
  in the fields: they are enums and IDs only.
- **Migration.** None. Every existing appearance lacks `route`, so it renders
  exactly as before, and existing fixtures and snapshots stay unchanged.

## Open decisions for Maciej

See ADR-0037 §Open decisions. In short:

1. How a curve is described: qualitative arc tokens (recommended),
   mapped via-points only, or presentation-only coordinates in a config file.
2. How a course change is modelled: a transit location with a destination update
   (recommended), a new course-change record, or no turn drawn (an abandoned stub
   plus the final leg).
3. Whether to draw in-transit legs before arrival: dashed toward the projected
   destination (recommended), or nothing until the arrival is read (as today).
