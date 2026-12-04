# Non-linear travel paths on the map

Status: Accepted design (BOB-20261130-9YB0TV,
[ADR-0037](../adrs/0037-nonlinear-travel-paths.md), accepted 2026-12-01 with
option (a) on all three decisions).

## Request

Maciej (30 November 2026): star-to-star travel is normally a straight line, but a
few narrative-important journeys are not:

1. **Curved approach (Book 3).** Icarus and another Bob sneak up on the Others
   along a curved path rather than flying straight in.
2. **Mid-flight course change (Book 4).** Bender and Bob head for one system, then
   turn toward another before arriving.

Neither journey is in the canonical data yet. The code fixes the contract, and
the Extractor authors the fields when the chapters that need them are
extracted.

## How travel worked before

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

All of this still holds for data without the new fields.

## The coordinate rule

AGENTS.md says unknown book locations remain unmapped and coordinates are never
invented. This design keeps that rule strictly for **data**: no authored field
holds x/y/z, a distance, or an angle. A non-linear path is described with
**qualitative tokens** that refer only to locations that already have catalogue
coordinates. The renderer turns those tokens into a **schematic** curve. That
curve is presentation only, like ADR-0021's qualitative aggregates: it never
becomes a location, a coordinate, a measurement or a camera target, and the
Travel history row calls it approximate.

## Data model (all optional; absent means a straight line as before)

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
- `bow_away_from_location_id` or `bow_toward_location_id` (exactly one): a mapped
  location that sets the side of the bow.
- `via_location_ids`: ordered, unique mapped locations the path passes, only when
  the book names them. Real stars carry real coordinates, so this invents
  nothing.

### Mid-flight course change: a `transit` location whose destination changes

The model already has `transit` locations (origin and destination, no
coordinates) and lets a later `location_update` change any property. A course
change uses those fields plus one new update field:

1. Chapter X introduces `location:<journey>` (`kind: "transit"`, origin A,
   destination B), and the characters appear there.
2. Chapter Y updates it with `destination_location_id: C` and
   `course_change: { "turn": "early" | "midway" | "late" }`. Location updates
   carry no `effective_date`, so the change takes effect at Y's date. A journey
   changes course at most once; a second turn is a new transit location. A turn
   in the departure chapter itself goes on the introduction instead (ADR-0040):
   `initial_destination_location_id` is the heading it set out for,
   `destination_location_id` the new one, with `course_change` beside them.
3. Chapter Z has an appearance at C with
   `route: { "transit_location_id": "location:<journey>" }`. Its leg departs
   from the journey's origin A, even though the previous stop is the unmapped
   transit, and draws the course-change path instead of a straight line.

## Spoiler gating

- **Hard ceiling.** Everything comes from chapters up to Read through. Before
  Chapter Y is read, the update does not exist: the map shows at most "heading
  for B". The turn and C are never drawn, at any soft ceiling.
- **Soft ceiling.** Once Y is read, the journey is projected by date: chapters
  whose dates are not yet eligible at the soft ceiling do not count. Before Y's
  date the map shows the heading to B. At or after it, the map shows the turn.
- **In transit.** While a character's latest stop under both ceilings is the
  transit location, one extra leg runs from A toward the destination as known
  at the soft ceiling, dashed with an arrowhead. Once the arrival at C is read
  and its date is known at the soft ceiling, the full path is drawn solid and the
  in-transit leg disappears.
- **Curved approach.** The arc appears only when its arrival appearance is
  eligible, exactly like other legs. Its references resolve at the arrival's own
  moment; one that is unknown, unmapped or indeterminate there, or that lies in
  an endpoint's system, leaves the leg straight, so a curve never hints at an
  unread place.

## Rendering (React Three Fiber)

Geometry lives in `src/domain/travel-path.ts`.

- **Geometry.**
  - An arc is a quadratic Bézier. Its control point is the chord midpoint offset
    perpendicular to the chord, in the plane that holds the chord and the
    reference system, by `0.15` (slight) or `0.3` (wide) of the chord length,
    toward or away from the reference. If the reference is collinear with the
    chord, the offset uses galactic north.
  - A `via` path is a centripetal Catmull-Rom spline through the mapped points, so
    it never overshoots or forms loops.
  - A course change is the travelled path A → turn → C. The turn lies on the old
    heading A → B at `0.3`, `0.5` or `0.7` of its length. From the turn, a
    Bézier leaves along the old heading and bends to C.
- **Sampling.** Curves use 48 segments, built once per leg per render, not per
  frame. The same `Line` layers take the sampled points. `LineMaterial` dashes
  follow arc length, so the pulse runs along the curve. Chevrons and the
  in-transit arrowhead follow the sampled tangent.
- **Visual distinction.**
  - Travelled curves keep the cyan beam and pulse, so they read as travel.
  - For a course change, the abandoned rest of the old heading (turn → B) is a
    thin dashed line at 35% opacity, and a small hollow ring marks the turn.
  - In-transit legs are a single dashed line with an arrowhead and no pulse.
  - The Travel history row says "Approximate curved path", "Approximate path via
    …", "Changed course mid-flight; first headed for …" or "In transit to …", so
    the information is also available without WebGL.
- **Interaction.** Unchanged: routes stay non-raycastable and outside camera
  framing, hover and measurement.
- **Fallback.** If any endpoint or reference is unmapped, indeterminate or
  ineligible, the route breaks or straightens as before, and the list row still
  shows the stop. The test hook `__bobTravelRoutePresentation` gains
  `curvedLegs`, `courseChanges` and `inTransitLegs` counts; pulses and chevrons
  count travelled legs only.

## Schema, validation and authoring

- **Schema.** `appearance.route` (`$defs/travel_route`) is a closed object.
  `shape: "arc"` requires `bow` and exactly one side reference. `shape: "via"`
  requires a non-empty, unique `via_location_ids`. `transit_location_id` stands
  alone. `course_change` is allowed on `location_update` only together with
  `destination_location_id`, and on a transit introduction (ADR-0040) only
  together with `initial_destination_location_id`, which in turn requires it.
- **Semantic checks (`narrative:validate`).**
  - In reading order: every route reference is an available location, never the
    arrival location and never a transit location; `transit_location_id` names a
    transit location; `course_change` appears only on a transit location's
    update (or its introduction, ADR-0040), names a new destination, and at most
    once per journey. An introduction's initial destination differs from the
    origin and the new destination.
  - At the arrival chapter's moment, with the chapters read so far: the arrival
    and every reference lie in mapped systems, references outside the arrival's
    system, via systems all different; a journey's end arrives in its
    destination system from a mapped origin in another system; a course
    change's abandoned heading is not in the same mapped system as the origin or
    the new destination (an unmapped one is not an error).
  - A route on a leg that cannot be drawn (for example, the previous stop is in
    the same system) is not an error; the leg is simply not drawn, as before.
- **Mentions and activity.** Route references are not structural mention
  targets and add no activity: a place passed on the way is not a visit.
- **Authoring.** The Extractor authors these fields only where the chapter
  explicitly describes a non-direct path or a turn, never by inference, and lists
  them in the chapter's extraction-check summary (`docs/chapter-extraction.md`
  §Non-direct travel). The fields hold enums and IDs only, never book text.
- **Migration.** None. Every existing appearance lacks `route`, so it renders
  exactly as before, and existing fixtures and snapshots stay unchanged.

## Decisions (accepted 2026-12-01)

1. **Curve description:** qualitative arc tokens relative to a mapped location,
   with mapped `via_location_ids` allowed alongside them.
2. **Course change model:** the existing transit location, a
   `destination_location_id` update and `course_change.turn`.
3. **In-transit legs before arrival:** dashed, with an arrowhead, toward the
   soft-ceiling destination.
