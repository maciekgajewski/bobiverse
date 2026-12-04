# BOB-20261204-NZHBEC: course change in a transit's departure chapter

Status: In progress
Phase: 3 (character histories and travel tools)
Last updated: 2026-12-04

## Objective and user-visible outcome

Implement Proposed
[ADR-0039](../adrs/0039-departure-chapter-course-change.md). A transit
introduction may carry `initial_destination_location_id` plus `course_change`, so
a journey that departs toward X and turns toward Y in the same chapter (Bob in 4.2)
is drawn and described exactly like an ADR-0037 course change. Current data has no
such journey, so the live app does not change.

## Authorization

Maciej asked for this (BE-25 follow-up 3b, relayed by the Piotr Developer Manager,
2026-12-04). The manager asked for review branch
`bob-20261204-transit-initial-destination` from `c09ee66`, with no chapter data, no
landing and no deploy. The ADR is Proposed and awaits Maciej's acceptance.

## Binding references

- `../adrs/0037-nonlinear-travel-paths.md` (amended by ADR-0039 decision 1)
- `../adrs/0039-departure-chapter-course-change.md` (Proposed)
- `../design/nonlinear-travel-paths.md`
- `../design-principles.md` §1 (ceilings)

## In scope

1. Schema `location`: the two optional fields with `dependentRequired` both ways,
   excluded from `star_system` and from non-transit kinds. Mirrored in the data
   model doc.
2. `src/narrative/model.ts`:
   - `transitCourseAt` reads the turn from the introduction;
   - `trackTravelLocations` checks the transit kind and the distinct initial
     destination, and counts the turn as the journey's course change;
   - the initial destination is a resolved reference;
   - introductions are projected without the two keys (`introductionMetadataKeys`).
3. `schema-diagnostics.ts` location properties.
4. Unit tests, and docs (data model, ADR).

## Out of scope

Rendering and copy (reused unchanged), chapter data, and the BE-25 4.2 record.

## Acceptance criteria

- Existing data and snapshots are unchanged.
- The departure-chapter turn projects the `course_change` path and
  "changed course from" copy from its chapter.
- The journey is absent before its chapter is read.
- A later second course change, an initial destination equal to the origin or
  the new destination, an unpaired field, or the fields on a non-transit are all
  rejected.

## Validation

The fast checks, then one full three-browser e2e run plus CSP (projection code
changes).

## Risks

- ADR-0039 numbering clashes with the parent-source branch.
- `introductionMetadataKeys` / `projectableIntroduction` also exist on the
  parent-source branch (with `parent_source`). The second to land merges the key
  lists.
