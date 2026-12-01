# BOB-20261201-8VKETK: clickable travel lines, the journey card and exploration visuals

Status: Draft
Phase: 3 (character histories and travel tools)
Last updated: 2026-12-01

## Objective and user-visible outcome

Travel lines on the map can be hovered and clicked. That covers a selected
character's route and the Bob exploration layer. Hover shows a tooltip. A click
opens a Journey card: the travellers, origin → destination, and the chapters,
all as links. Narrative stars keep priority over lines, and lines take priority
over background stars. The exploration layer uses the same beam and pulse as
travel history instead of its thicker muted lines.

## Authorization

Maciej requested this on 1 December 2026 (PDM-35), relayed by the Piotr
Developer Manager. This task covers the design and the Proposed ADR only.
Implementation needs ADR-0038 to be accepted and Maciej's answers to the open
decisions in the design (§9). No code, data, deploy or landing is authorised
yet.

## Binding references

- `../../AGENTS.md`
- `../design-principles.md` §1–§3
- `../technical-design.md` §8.4, §9.1, §10 and §12
- [ADR-0030](../adrs/0030-in-app-back-via-browser-history.md),
  [ADR-0037](../adrs/0037-nonlinear-travel-paths.md),
  [ADR-0038](../adrs/0038-selectable-travel-journeys.md)
- `../design/travel-lines-and-exploration.md`
- `BOB-20260802-9DD2D7-character-travel-history.md`,
  `BOB-20261115-YM65RA-screen-space-pick.md`,
  `BOB-20261201-HJQFP3-map-layers.md`

## Scope (after acceptance)

- The `travel` selection kind and `isSelectionIdentity`. Journey ID, resolution
  and eligibility in `src/narrative/journeys.ts`.
- `nearestTravelPick`, plus the tiered hover and pick in `MapScene`'s `Scene`.
- The hover tooltip, and the Journey card in `ObjectInspector` and the
  breadcrumb.
- `ExplorationCorridors` rendering through `TravelRouteSegment`, with emphasis,
  overlap skipping and one shared pulse clock.
- The Journey links in Travel history rows and in Chronicle arrival and
  departure entries, if decision 8 (a) is chosen.
- Unit, component, e2e and performance tests. Updates to the technical design.

## Out of scope

- Chapter data, the schema and extraction rules. Leg and corridor derivation
  rules.
- Search entries, URLs and deep links for journeys.
- Named or described journeys.

## Acceptance criteria

To be finalised after the open decisions. At minimum:

1. With no line in range, star hover, picking and captions behave exactly as
   before. That includes the WISE 0855-0714 and Sol case.
2. A pointer within the line radius of a drawn leg, with no narrative star
   centre in range, hovers or picks the leg, even over a background star.
3. Picking or hovering a line never moves the camera.
4. The Journey card shows only data inside both ceilings. Moving either ceiling
   so that the leg disappears from the map also removes it from the inspector
   stack, with the shared announcement.
5. Back and Forward work through journey cards (ADR-0030). Nothing is persisted.
6. Exploration corridors use the travel-history beam widths, colours and
   pulse, or chevrons under reduced motion.
7. The travel performance spec passes with the layer on and about 90 corridors.

## Validation

The standard fast checks and the tests in design §8. One full 3-browser e2e run
plus CSP before review.

## Log

### 2026-12-01 (Europe/Warsaw)

- Design doc and Proposed ADR-0038 written on
  `bob-20261201-travel-lines-design` from origin/master `1d0000d`.
