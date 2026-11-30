# ADR-0037: non-linear travel paths

Status: Proposed
Date: 2026-11-30

Numbering depends on the `replicant_of` ADR (number 0035) and the technology
milestone-field ADR (number 0036), both on pending branches. `tasks.py check` requires
contiguous numbers, so this ADR can land only after both, or it must be
renumbered when it lands.

## Context

Travel legs are straight segments between the mapped systems of adjacent
appearances (`characterTravelLegs`, `TravelRouteSegment`). Maciej asked for two
narrative journeys that are not straight. One is a curved approach (Book 3,
Icarus and another Bob sneaking up on the Others). The other is a mid-flight
course change (Book 4, Bender and Bob). AGENTS.md forbids invented coordinates,
and the design principles require the map to respect both ceilings. Details are
in [`nonlinear-travel-paths.md`](../design/nonlinear-travel-paths.md).

## Decision (proposed)

1. **No coordinates in data.** Non-linear paths are authored only as qualitative
   tokens and IDs of mapped locations. The renderer derives a schematic curve
   that is presentation only: it is never a location, a measurement, a camera
   target or a pick target, and the UI labels it approximate.
2. **Curves.** There is an optional `route` on the arrival appearance:
   - `shape: "arc"` with `bow: "slight" | "wide"` and one
     `bow_away_from_location_id` / `bow_toward_location_id`;
   - or `shape: "via"` with mapped `via_location_ids`.
3. **Course changes.** They use the existing `transit` location. A later
   `location_update` changes `destination_location_id` and adds
   `course_change: { turn: "early" | "midway" | "late" }`. The arrival
   appearance links the journey with `route.transit_location_id`.
4. **Ceilings.**
   - Course updates from unread chapters do not exist for the map, so the turn
     and the new destination stay hidden.
   - Read updates are projected at the soft ceiling: the heading to B before the
     change date, the turn at or after it.
   - Arcs follow the arrival appearance's eligibility, and they straighten when
     the side reference is ineligible.
5. **Rendering.**
   - Arcs are quadratic Béziers; via paths are centripetal Catmull-Rom splines;
     each is sampled at 32 to 64 points and drawn with the existing beam layers.
   - A course change shows a faint, dashed, abandoned heading ending at a turn
     marker, then the new course.
   - In-transit legs are dashed, with an arrowhead.
   - Anything unmapped falls back to today's behaviour.
6. **No migration.** All fields are optional. Absent means straight, and existing
   data renders unchanged.

## Consequences

- The schema and semantic validation gain `appearance.route` and the
  transit-only `course_change`. The Extractor checklist gains a "non-direct path"
  item.
- `characterTravelLegs` gains path metadata per leg, and MapScene gains curve
  sampling. The travel-history rows gain "approximate path" or "changed course"
  text.
- A schematic curve can mislead about exact geometry. The approximate label and
  the presentation-only rule contain that risk.

## Alternatives considered

- **Authored 3D waypoints or offsets.** Rejected: they invent coordinates.
- **Named deep-space locations with coordinates.** Rejected for the same reason.
  Unmapped named points stay unmapped, as today.
- **A separate `journeys` dataset.** Rejected for now: it would be a second
  travel source beside appearances, which BOB-20260802-9DD2D7 forbids.

## Open decisions

1. **How a curve is described.**
   - (a) qualitative arc tokens relative to a mapped location;
   - (b) only mapped via-points, so no arc without a named star;
   - (c) presentation-only coordinates in a Maciej-owned config such as
     `data/config/map-display.json`.

   Recommend (a), with (b) allowed alongside it.

2. **How a course change is modelled.**
   - (a) a transit location plus a destination update and a turn token;
   - (b) a new `course_change` record on the appearance that reveals it;
   - (c) no turn geometry: an abandoned A→B stub plus a straight A→C leg.

   Recommend (a), which reuses existing projection rules.

3. **In-transit legs before arrival.**
   - (a) dashed toward the soft-ceiling destination;
   - (b) nothing until the arrival is read (as today);
   - (c) list text only.

   Recommend (a).

## Follow-up

Draft task BOB-20261130-9YB0TV covers implementation after acceptance.
