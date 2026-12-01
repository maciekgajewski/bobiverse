# BOB-20261130-9YB0TV: non-linear travel paths on the map

Status: In progress
Phase: 3 (character histories and travel tools)
Last updated: 2026-12-01

## Objective and user-visible outcome

A few narrative journeys render as curves or as a mid-flight course change
instead of straight legs: a curved approach (Book 3, Icarus and another Bob) and
a course change (Book 4, Bender and Bob). A journey still under way is drawn
dashed toward its destination. Every other leg stays as it is.

Until the Extractor authors the new fields, no appearance carries a `route` and
no transit location changes course, so the live app does not change.

## Authorization

Maciej requested the feature on 30 November 2026 and accepted ADR-0037 on
1 December 2026 with option (a) on all three open decisions, relayed by the
Piotr Developer Manager. The manager asked for the implementation on review
branch `bob-20261201-nonlinear-travel-paths` from origin/master `09bab5b`, with
no chapter data changes, no deploy and no landing.

## Binding references

- `../../AGENTS.md` (never invent coordinates)
- `../design-principles.md` §2.3–§2.5
- `../data-model-definition.md` (appearances, `transit` locations)
- `../technical-design.md` (travel history)
- [ADR-0037](../adrs/0037-nonlinear-travel-paths.md)
- `../design/nonlinear-travel-paths.md`
- `../chapter-extraction.md` §Non-direct travel
- `BOB-20260802-9DD2D7-character-travel-history.md`

## Scope

- Schema: `appearance.route` (`$defs/travel_route`) and `location_update.course_change`
  (`$defs/course_change`), mirrored in `data-model-definition.md`.
- Semantic validation in `narrative:validate`, in two layers (reading-order
  references and kinds; mapped systems at the arrival's moment).
- Travel projection: resolved `route` and `transit` on stops; `path` and
  `in_transit` on legs (`characterTravelLegs`).
- Geometry (`src/domain/travel-path.ts`) and MapScene rendering: arcs, via
  splines, course changes with the abandoned heading and turn ring, in-transit
  dashed legs with an arrowhead.
- Travel history row text.
- Extractor rules in `chapter-extraction.md`.
- Unit and component tests.

## Out of scope

- Authored coordinates of any kind.
- Chapter data: the Extractor authors the fields after this lands.
- Changing straight legs, and Chronicle arrival/departure entries (D7).

## Acceptance criteria

1. Data without `route` or `course_change` renders exactly as before.
2. An unread course-change chapter never reveals the turn or the new
   destination, at any soft ceiling.
3. Once it is read, the map shows the heading to the old destination before the
   change chapter's date and the turn at or after it.
4. A final stop at a transit location draws one dashed leg with an arrowhead
   toward the destination known at the soft ceiling; once the arrival is known
   there, the path is drawn solid instead.
5. Arcs and via paths straighten when a reference is unresolved, unmapped or in
   an endpoint's system.
6. No authored or derived curve point is used as a location, a measurement, a
   camera target or a pick target.
7. The Travel history row describes each non-direct or in-transit stop in words.

## Validation

The standard fast checks, `tests/unit/nonlinear-travel.test.ts`, the
ObjectInspector component test, and one full 3-browser e2e plus CSP run before
review.

## Manual test checklist (Maciej)

No canonical chapter uses the new fields yet, so the first two checks are
regressions and the rest need the Extractor's data (or a local, uncommitted
fixture edit).

1. Select Bob (or any traveller) in Chapter mode: the routes look as before
   (straight cyan beams with a moving pulse; chevrons with reduced motion), and
   the Travel history rows have no new text.
2. Picking, hovering and framing stars near a route behave as before.
3. After a curved approach is authored: at its arrival chapter, the leg bows
   smoothly to one side and the row reads "Approximate curved path"; at an
   earlier Read through it is not drawn at all.
4. After a course change is authored, set Read through to the chapter before the
   turn: the journey is a dashed line with an arrowhead toward the original
   destination, and the row reads "In transit to …". Nothing hints at the new
   destination.
5. Move Read through to the turn chapter: the dashed line now bends toward the new
   destination, with a faint dashed stub toward the old one and a small ring at
   the turn; the row reads "In transit to …; changed course from …". In Date mode
   before that chapter's date, it shows the old heading again.
6. Move Read through to the arrival chapter: the path is drawn solid with the
   pulse, and the row reads "Changed course mid-flight; first headed for …".

## Log

### 2026-11-30 (Europe/Warsaw)

- Design doc and Proposed ADR-0037 written on
  `bob-20261130-nonlinear-travel-design` from origin/master `1615e26`.

### 2026-12-01 (Europe/Warsaw)

- Maciej accepted ADR-0037 with option (a) on all three decisions.
- Implementation on `bob-20261201-nonlinear-travel-paths` from origin/master
  `09bab5b` (docs brought over from `ffb7178`).
