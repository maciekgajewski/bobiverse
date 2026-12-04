# ADR-0040: course change in a transit's departure chapter

Status: Accepted
Date: 2026-12-04

## Context

ADR-0037 decision 3 models a mid-flight course change as a later
`location_update` of the transit location, with a new `destination_location_id`
and `course_change.turn`. A chapter may not update an entity it introduces
(`Chapter X cannot update its own introduction`). So a journey that sets out for
one system and turns toward another in the same chapter cannot be recorded. Book 4
needs exactly that: in 4.2, Bob departs and turns within the chapter. The BE-25
Extractor dropped the 4.2 course change for this reason. Maciej asked (relayed by
the Piotr Developer Manager, BE-25 follow-up 3b) for this to be allowed, for
example through an `initial_destination_location_id`. The change amends an
accepted ADR's decision, so it needs an ADR.

## Decision

1. **Fields on the transit introduction.** A `transit` location introduction may
   carry `initial_destination_location_id` (the destination it set out for)
   together with `course_change: { turn }`. Each requires the other
   (`dependentRequired`). Neither is allowed on another kind, and
   `destination_location_id` is the new heading.
2. **Meaning.** It is equivalent to introducing the transit toward the initial
   destination and changing course in the same chapter. It is the journey's one
   course change, so a later `course_change` update is rejected as for any
   journey. The initial destination must differ from the origin and the new
   destination, and it resolves like any reference.
3. **Projection.** Like an update's `course_change`, both fields are journey
   metadata read by `transitCourseAt`, not location properties. They fill the
   existing course-change state (abandoned destination and turn), so the map
   draws A → turn → C with the faint dashed abandoned heading, and the travel copy
   reads "changed course from …", unchanged from ADR-0037.
4. **Ceilings.** The turn exists from the introducing chapter's date and only
   once that chapter is read. Before that, the journey does not exist at all.
   There is no moment at which only the initial heading shows, because departure
   and turn share one chapter moment. No new spoiler surface is added.
5. **No migration.** Optional fields, and existing data is unchanged.

## Consequences

- The Extractor can record Bob's 4.2 turn (and any similar departure turn)
  without inventing a second chapter or a second transit location.
- Validation (`trackTravelLocations`), projection (`transitCourseAt`,
  introduction metadata keys) and schema diagnostics change. The renderers
  and the copy are reused as they are.
- Two ways to record a course change now exist. The rule is that a turn in the
  departure chapter goes on the introduction, and a turn in a later chapter on
  an update.

## Alternatives considered

- **Allow a chapter to update its own introduction for transits.** That breaks a
  general invariant to serve one case.
- **A second transit location for the leg after the turn.** It loses the turn
  geometry and the abandoned heading that ADR-0037 draws.
- **Author only the final destination.** It drops a fact the chapter states.

## Follow-up

- Task `BOB-20261204-NZHBEC-transit-initial-destination.md` implements it.
- `docs/data-model-definition.md` (transit) and
  `docs/design/nonlinear-travel-paths.md` (course change model) gain the
  departure-chapter form.
- Numbering: this ADR was drafted as 0039 alongside the parent-source ADR-0039
  and renumbered to 0040 when that one landed first.
