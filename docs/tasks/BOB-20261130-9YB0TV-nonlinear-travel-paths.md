# BOB-20261130-9YB0TV: non-linear travel paths on the map

Status: Draft
Phase: 3 (character histories and travel tools)
Last updated: 2026-11-30

## Objective and user-visible outcome

A few narrative journeys render as curves or as a mid-flight course change
instead of straight legs: a curved approach (Book 3, Icarus and another Bob) and
a course change (Book 4, Bender and Bob). Every other leg stays as it is.

## Authorization

Maciej requested the feature on 30 November 2026, relayed by the Piotr Developer
Manager. This task covers the design and the Proposed ADR only. Implementation
needs ADR-0037 to be accepted and Maciej's answers to its open decisions. No
code, data, deploy or landing is authorised yet.

## Binding references

- `../../AGENTS.md`
- `../design-principles.md` §2.3–§2.5
- `../data-model-definition.md` (appearances, `transit` locations)
- `../technical-design.md` (travel history)
- [ADR-0037](../adrs/0037-nonlinear-travel-paths.md)
- `../design/nonlinear-travel-paths.md`
- `BOB-20260802-9DD2D7-character-travel-history.md`

## Scope (after acceptance)

- Schema and semantic validation for `appearance.route` and transit
  `course_change`.
- Leg path metadata in `characterTravelLegs`.
- Curve sampling and the abandoned-heading and in-transit visuals in MapScene.
- Travel-history row text.
- Fixtures and unit, component and e2e tests.
- Extractor checklist item.

## Out of scope

- Authored coordinates of any kind.
- Book 4 data, until it is extracted.
- Changing straight legs.

## Acceptance criteria

To be finalised after the open decisions. At minimum:

1. Data without `route` renders exactly as today.
2. An unread course-change chapter never reveals the turn or the new
   destination, at any soft ceiling.
3. Once it is read, the map shows the heading before the change date and the
   turn at or after it.
4. Arcs straighten when their reference is ineligible or unmapped.
5. No authored or derived curve point is used as a location, a measurement, a
   camera target or a pick target.

## Validation

The standard fast checks, plus targeted route unit tests and a Chromium route
e2e. The full 3-browser e2e runs once before landing.

## Log

### 2026-11-30 (Europe/Warsaw)

- Design doc and Proposed ADR-0037 written on
  `bob-20261130-nonlinear-travel-design` from origin/master `1615e26`.
- ADR numbering depends on the pending ADRs numbered 0035 and 0036.
