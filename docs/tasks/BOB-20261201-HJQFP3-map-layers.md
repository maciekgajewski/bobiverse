# BOB-20261201-HJQFP3: Map Layers control and the Bob exploration layer

Status: Done
Phase: 3 (character histories and travel tools)
Last updated: 2026-12-01

## Objective and user-visible outcome

A **Map layers** icon button sits under **Reset view** in the map's top-right
corner. It opens a small popover with one overlay switch, **Bob travels**
("Bob exploration"). When it is on, the map shows how the Bobs spread out: one
muted slate-cyan corridor for the first Bob arrival into each star system, plus
hand-picked notable journeys, all within the reader's Read through and Viewed at
ceilings. A selected character's bright pulsed route still draws on top.

## Authorization

Maciej approved the Map Layers proposal (PDM-33) on 1 December 2026, relayed by
the Piotr Developer Manager, who asked for the implementation on review branch
`bob-20261201-map-layers` from origin/master `065f07d`, with no chapter data
changes, no deploy and no landing.

## Binding references

- `../../AGENTS.md` (never invent coordinates)
- `../design-principles.md` §2.3–§2.5 (spoiler ceilings)
- `../data-model-definition.md` (appearance `notable_journey`)
- `../chapter-extraction.md` §Notable journeys
- `../technical-design.md` §10 and §12 (map controls, travel history)
- [ADR-0035](../adrs/0035-replicant-of-field.md) (`replicant_of`)
- [ADR-0037](../adrs/0037-nonlinear-travel-paths.md) (shared path geometry)
- Design note: "Map Layers control & Bob travels layer" (Designer mocks)

## Scope

- `LayersControl` (button, badge, popover dialog, `L` / `Esc`, focus trap,
  click-outside) and the `.map-controls` stack; Reset view's tooltip opens left.
- `ReaderProgress.mapLayers.bobTravels`, persisted in `bobiverse.app-state.v2`
  (absent means off); toggling announces "Bob travels shown." / "hidden." and
  never changes the camera or either ceiling.
- `bobExplorationCorridors` in `src/narrative/map-layers.ts`: first-arrival tree,
  co-arrival dedup by corridor, notable journeys.
- Schema hook: appearance `notable_journey: true` (const), validated in
  `narrative:validate` (the appearance must arrive in a mapped system), and
  documented for the Extractor.
- `ExplorationCorridors` in `MapScene`, sharing `travelRouteGeometry`.

## Out of scope

- Tagging any notable journey in chapter data (the Extractor does that after
  this lands).
- Other overlays or a base-map row in the popover.

## Acceptance criteria

1. Off by default; no corridors are drawn and the app looks as before.
2. With the layer on, each star system shows only the leg of its first Bob
   arrival; later trips to a visited system are not drawn.
3. Bobs who arrive together on the same path share one corridor.
4. Non-Bob characters never add corridors.
5. Notable journeys appear for both straight and curved legs, only once both
   ceilings reach them.
6. Moving Read through or Viewed at earlier removes later corridors.
7. The setting survives a reload; toggling never zooms or moves the camera.
8. The popover is a labelled dialog with a `role="switch"`; `L` toggles it
   (not while typing or with another dialog open), `Esc` closes it and returns
   focus to the button, and Tab stays inside it.

## Validation

The standard fast checks, `tests/unit/map-layers.test.ts`,
`tests/component/LayersControl.test.tsx`, the App and styles tests,
`tests/e2e/map-layers.spec.ts`, and one full 3-browser e2e plus CSP run before
review.

## Manual test checklist (Maciej)

1. Open the app: a stacked-layers button sits just under Reset view (desktop and
   phone). Hover Reset view: its tooltip opens to the left and does not cover
   the Layers button.
2. Press `L` (or tap the button): the Layers popover opens with **Bob travels**
   and the subtitle "Bob exploration". Press `Esc`: it closes and focus returns
   to the button. Typing `l` in the search box does not open it.
3. Turn **Bob travels** on: a cyan dot appears on the button, muted corridors
   fan out from Sol, and the camera does not move.
4. Step Read through back and forward: corridors appear only for systems the
   Bobs have reached by then; a return trip never adds a second line.
5. Select Bob: his bright pulsed route draws over the muted corridors.
6. Reload: the layer is still on. Turn it off: everything looks as before.

## Log

### 2026-12-01 (Europe/Warsaw)

- Implementation on `bob-20261201-map-layers` from origin/master `065f07d`.
- Review (manager): clear to land after folding in two mutation-test catches
  (a later Bob arrival from a third system is not drawn unless notable; an
  in-transit leg is never drawn), keeping the layer on return to the pre-book
  zero state, and ending map-tap suppression at the click, `pointercancel` or
  the next `pointerdown`, for map events only.
