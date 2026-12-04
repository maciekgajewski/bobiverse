# ADR-0037: non-linear travel paths

Status: Accepted
Date: 2026-12-01
Amended by: ADR-0040 (decision 3, the departure-chapter turn)

## Context

Travel legs are straight segments between the mapped systems of adjacent
appearances (`characterTravelLegs`, `TravelRouteSegment`). Maciej asked for two
narrative journeys that are not straight. One is a curved approach (Book 3,
Icarus and another Bob sneaking up on the Others). The other is a mid-flight
course change (Book 4, Bender and Bob). AGENTS.md forbids invented coordinates,
and the design principles require the map to respect both ceilings. Details are
in [`nonlinear-travel-paths.md`](../design/nonlinear-travel-paths.md).

Maciej accepted this ADR on 2026-12-01 (relayed by the Piotr Developer Manager),
choosing option (a) on all three open decisions: qualitative arc tokens with
mapped via-points allowed alongside them; a course change modelled as a transit
location's destination update with a turn token; and in-transit legs drawn
dashed toward the soft-ceiling destination.

## Decision

1. **No coordinates in data.** Non-linear paths are authored only as qualitative
   tokens and IDs of mapped locations. The renderer derives a schematic curve
   that is presentation only: it is never a location, a measurement, a camera
   target or a pick target, and the Travel history row calls it approximate.
2. **Curves.** There is an optional `route` on the arrival appearance:
   - `shape: "arc"` with `bow: "slight" | "wide"` and exactly one of
     `bow_away_from_location_id` / `bow_toward_location_id`;
   - or `shape: "via"` with an ordered, unique `via_location_ids`, only where the
     chapter names the places passed.
3. **Course changes.** They use the existing `transit` location. A later
   `location_update` sets a new `destination_location_id` and adds
   `course_change: { turn: "early" | "midway" | "late" }`, effective at that
   chapter's date (location updates carry no `effective_date`). There is at most
   one course change per journey. The arrival appearance ends the journey with
   `route: { transit_location_id }`, and its leg departs from the journey's
   origin.
   _Amended by ADR-0040: a turn
   in the transit's departure chapter is recorded on the transit's introduction
   with `initial_destination_location_id` and `course_change`, because a chapter
   cannot update its own introduction. It is the journey's one course change._
4. **Ceilings.**
   - A course change from an unread chapter does not exist for the map, so the
     turn and the new destination stay hidden at every soft ceiling.
   - A read change is applied by date: before its chapter's date the journey
     still heads for the old destination; at or after it, the map shows the turn.
   - Arc and via references resolve at the arrival's own moment; an unknown,
     unmapped or indeterminate reference, or one that coincides with an endpoint,
     leaves the leg straight.
5. **In transit.** When a character's latest stop under both ceilings is a
   transit location, one extra leg runs from its origin toward its destination
   as projected at the soft ceiling (including a known course change). It is
   dashed with an arrowhead and has no pulse.
6. **Rendering.**
   - Arcs are quadratic Béziers; via paths are centripetal Catmull-Rom splines;
     both are sampled at 48 segments and drawn with the existing beam layers.
   - A course change draws the travelled path A → turn → C, with a faint dashed
     line from the turn toward the abandoned destination and a hollow ring at the
     turn.
   - Anything unmapped falls back to today's behaviour.
7. **Validation.** `narrative:validate` checks the route and course-change rules
   in two layers (references and kinds in reading order; mapped systems at the
   arrival's moment). Route references are not mention targets and add no
   activity.
8. **No migration.** All fields are optional. Absent means straight, and existing
   data renders unchanged.

## Consequences

- The schema gains `appearance.route` (`$defs/travel_route`) and the
  transit-only `course_change` on `location_update`. The extraction rules gain a
  "non-direct path" item for the Extractor.
- Travel stops carry the resolved `route` and `transit` state, and legs carry an
  optional `path` and `in_transit` flag. MapScene gains curve sampling. Travel
  history rows gain "Approximate curved path", "Approximate path via …",
  "Changed course mid-flight" and "In transit to …" text.
- A schematic curve can mislead about exact geometry. The approximate wording and
  the presentation-only rule contain that risk.
- The Chronicle's arrival and departure entries (D7) still use adjacent stops and
  ignore routes.

## Alternatives considered

- **Authored 3D waypoints or offsets.** Rejected: they invent coordinates.
- **Named deep-space locations with coordinates.** Rejected for the same reason.
  Unmapped named points stay unmapped, as today.
- **A separate `journeys` dataset.** Rejected: it would be a second travel source
  beside appearances, which BOB-20260802-9DD2D7 forbids.
- **Only mapped via-points (decision 1 (b)), or presentation-only coordinates in a
  config file (1 (c)).** Not chosen; via-points remain available alongside arcs.
- **A course-change record on the appearance (2 (b)), or no turn geometry (2
  (c)).** Not chosen: the transit location reuses existing projection rules.
- **No in-transit legs (3 (b)) or list text only (3 (c)).** Not chosen.

## Follow-up

Task BOB-20261130-9YB0TV implements this ADR. The Extractor authors the fields
when the Book 3 and Book 4 chapters that need them are extracted.
