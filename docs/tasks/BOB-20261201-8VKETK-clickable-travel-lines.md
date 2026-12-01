# BOB-20261201-8VKETK: clickable travel lines, the journey card and exploration visuals

Status: Done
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
Developer Manager. On 1 December 2026 he accepted ADR-0038 with all eight
recommended (a) defaults (design §9) and authorised the implementation on a
review branch, `bob-20261201-clickable-travel-lines`, for independent review.
He then added in-transit Bob departures to the exploration layer (ADR-0038
decision 8). Independent Codex plus mutation review approved `f22b30b`.
Maciej authorised landing on `master` after that approval; deploy is not
authorised.

## Accepted decisions

1. (a) A derived, selectable journey; no entity and no data change.
2. (a) Story-known (captioned) systems plus the selected one beat lines.
3. (a) 6 px fine and 14 px coarse line hit radius.
4. (a) The exact beam, with the age fade by first-arrival order.
5. (a) Corridors under a visible route are skipped; the rest are muted to 45%
   with pulses running.
6. (a) An open Journey card draws its leg at full strength plus the traveller's
   other legs as context, with no camera move.
7. (a) "Other journeys on this route" hides traversals past Viewed at.
8. (a) Travel history rows and star-system Chronicle arrival and departure
   entries link to the Journey card; no search.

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

## Scope

- The `travel` selection kind and `isSelectionIdentity`. Journey ID, resolution
  and eligibility in `src/narrative/journeys.ts`.
- `nearestTravelPick`, plus the tiered hover and pick in `MapScene`'s `Scene`.
- The hover tooltip, and the Journey card in `ObjectInspector` and the
  breadcrumb.
- `ExplorationCorridors` rendering through `TravelRouteSegment`, with emphasis,
  overlap skipping and one shared pulse clock.
- The Journey links in Travel history rows and in Chronicle arrival and
  departure entries.
- In-transit Bob departures in the exploration layer, superseded by a completed
  Bob arrival in the destination (ADR-0038 decision 8).
- Launch origins (Maciej, 1 December 2026): optional `origin_location_id` on a
  character's earliest appearance (schema, `narrative:validate`, data-model
  and extraction docs), giving the initial leg origin → location with no
  invented earlier chapter in Travel history, the Journey card and the
  exploration layer. Mulder's 2.4 appearance launches from Epsilon Eridani.
- Unit, component, e2e and performance tests. Updates to the technical design.

## Out of scope

- Leg derivation rules, apart from in-transit exploration corridors and
  launch origins.
- Search entries, URLs and deep links for journeys.
- Named or described journeys.

## Acceptance criteria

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
8. An in-transit Bob departure toward a system no Bob has reached is drawn
   dashed with an arrowhead; a completed Bob arrival there inside the ceilings
   replaces it with the first-arrival corridor.

## Validation

The standard fast checks and the tests in design §8. One full 3-browser e2e run
plus CSP before review.

## Log

### 2026-12-01 (Europe/Warsaw)

- Design doc and Proposed ADR-0038 written on
  `bob-20261201-travel-lines-design` from origin/master `1d0000d`.
- ADR-0038 accepted with all eight (a) defaults; implementation started on
  `bob-20261201-clickable-travel-lines` from `0a0d810`.
- Maciej added in-transit Bob departures to the exploration layer.
- Performance (piotr, headless Chromium, Read through 3.76, 13 corridors, a
  selected route skipping 1 and muting 12): Bob travels on adds 48 draw calls
  (517 → 565, four `Line2` per corridor), character selection median 75.4 →
  85.3 ms, frame interval median 33.3 ms either way. The batched
  `LineSegments2` fallback is not needed; the new layer-on scenario in
  `tests/performance/character-travel-selection.spec.ts` guards it.
- Merged master `862069f` (BE-21 launch-origin stops) with `--no-ff`.
- Added `origin_location_id` and Mulder's 2.4 origin; at Read through 3.76 the
  Bob exploration graph is one component rooted at Sol with no unlinked
  Bob-visited system (`tests/unit/launch-origin.test.ts`).

- Independent Codex plus mutation review approved `f22b30b`. This docs-only
  commit marks the task Done and records the follow-ups below. No code or
  data changed after the reviewed tip.

## Follow-ups (non-blocking, pre-Book 4)

1. `model.ts:855` — pick the launch leg from the stop carrying
   `origin_location_id` rather than assuming index 0 in story order matches
   reading order.
2. `chronicle.ts:603` — derive Chronicle arrival/departure rows from the same
   leg candidates as the Journey card (so Mulder's launch-origin arrival also
   gets a Journey link) and add a Chronicle unit test pinning `journeyId`.
3. `map-layers.ts:89` — guard against a non-final or destinationless transit
   stop counting as first presence.
4. `MapScene.tsx:1673` — clip travel-line segments at the near plane instead
   of dropping the whole segment when zoomed in; also check `event.pointerType`
   at `MapScene.tsx:1831`.
5. `App.tsx:1333` — include the live announcement when following a
   previous-stop chapter link closes the Journey card.
6. `character-travel-selection.spec.ts:145` — tighten the perf spec
   corridor-count assertion and add e2e coverage for Forward/reload on
   ineligible journeys.
