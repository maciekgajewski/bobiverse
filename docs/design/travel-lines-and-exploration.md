# Clickable travel lines, the journey card and exploration visuals

Status: Accepted design (BOB-20261201-8VKETK,
[ADR-0038](../adrs/0038-selectable-travel-journeys.md)). Maciej accepted all
eight recommended (a) defaults in §9 on 1 December 2026, and added in-transit
Bob departures to the exploration layer (§5).

## 1. Request

Maciej (1 December 2026, PDM-35, relayed by the Piotr Developer Manager):

1. The Bob exploration layer's lines are too thick. They should reuse the exact
   travel-history visual, animation included.
2. Travel lines (a selected character's route and the exploration layer) get
   clickable hitboxes. Narrative stars take priority over travel lines, and
   travel lines over background stars. Hover shows a tooltip. A click opens an
   info card with the Bob(s), the route and systems, and the chapters, all as
   links.
3. Does this promote travel to an entity? (ADR-0038: no. It becomes a derived,
   selectable **journey**.)

## 2. How it works today (master `1d0000d`)

- **Legs.** `projectCharacterTravelHistories` makes the stops (both ceilings
  applied). `characterTravelLegCandidates` joins adjacent, definitely ordered
  stops in different mapped systems, adds ADR-0037 paths and the in-transit leg.
  `characterTravelLegs` collapses repeated corridors (`travelLegCorridorKey`) to
  the newest traversal. A leg is identified by its `arrival` stop.
- **Exploration.** `bobExplorationCorridors` keeps, for each system, the first
  Bob arrival leg plus `notable_journey` legs. It drops in-transit legs and
  merges legs that share a corridor into one `ExplorationCorridor` with
  `character_ids`. On the current data (Read through 3.76) that is 13
  corridors, one of them shared and one curved. BE-21's origin gap-fill and
  later books will raise this, so this design budgets for about 90.
- **Rendering.** `TravelRouteSegment` draws a travelled leg as an aura (8 px at
  12% of the age opacity), a glow (3.4 px at 42%) and a core (0.9 px at 100%),
  all in cyan, plus a dashed pulse (2.1 px) whose `dashOffset` advances in
  `useFrame` (`advanceTravelPulseOffset`), or two static chevrons when reduced
  motion is on. Opacity fades with age (`travelRouteOpacity`, 0.28 to 0.84).
  `ExplorationCorridors` uses its own layers instead: a 9.5 px slate halo at
  42% opacity, a 2 to 2.6 px core at 72% and a 0.8 px highlight, with no pulse.
  That opaque 9.5 px halo, plus a core at 72% against the beam's 3.4 px glow at
  about 24 to 35%, is why the corridors read as about three times heavier than
  a route.
- **Picking.** Picking is screen space only (`src/domain/star-picking.ts`,
  BOB-20261115-YM65RA). `mapPickCandidates` projects each component's centre,
  and `nearestScreenPick` takes the nearest centre within
  `max(10 px fine / 22 px coarse, projected 0.09 pc quad)`, with depth as the
  tie-break. Story-known and background stars are treated the same. A caption
  is a fallback when no centre is in range. `Scene` handles `pointermove`
  (hover), `pointerdown`/`pointerup` (`createPickGesture`, 10 px drag
  threshold) and `pointercancel` on `window`. An empty tap deselects. Lines,
  the grid and sprites never raycast.
- **Selection and history.** `SelectionIdentity` has the kinds `narrative`,
  `astronomy`, `component` and `chapter`. The inspector stack in `App.tsx`
  (`rootInspectorHistory`, `pushInspectorHistory`) is projected into same-URL
  `history.state` entries (`src/app-history.ts`, ADR-0030). There are no URLs,
  hashes or deep links. Selection is not persisted. A projection change prunes
  ineligible entries (`isSelectionEligibleInProjection`). A selected character
  focuses the camera on `last_known_location`. A chapter selection never moves
  the camera.

## 3. Journey identity (ADR-0038)

- `SelectionIdentity` gains `{ kind: "travel"; id: string }`. The `id` is
  `<character_id>@<source_chapter>#<appearance_index>` of the leg's arrival
  stop. For a corridor it is the representative leg's ID (`corridor.leg`, with
  `character_ids[0]`).
- A new `src/narrative/journeys.ts` holds `travelLegId(characterId, leg)`,
  `parseTravelLegId` and `resolveJourney(id, world, histories)`. Resolution
  searches the character's `characterTravelLegCandidates`, not the collapsed
  legs, so an older traversal opened from a Travel history row still resolves.
  The resolved `Journey` holds:
  - the anchor leg and character, and the departure stop (the stop before the
    arrival, or the transit origin);
  - the **co-travellers**: any character, Bob or not, with a candidate leg that
    has the same corridor key and an arrival at the same chapter and
    `effective_date`;
  - the **flags**: first Bob arrival and notable, taken from
    `bobExplorationCorridors` whether the layer is on or off;
  - **other journeys on this route**: every other candidate leg, from any
    character, with the same corridor key.
- Eligibility: a journey is eligible exactly while `resolveJourney` finds the
  leg. Histories already apply Read through and Viewed at, so the card can never
  show more than the map and the Travel history.

## 4. Picking: narrative stars > travel lines > background stars

All of this lives in the existing `Scene` pointer handlers, so the gesture,
drag threshold, interaction lock and zoomed mode behave as they do now. A new
pure helper `nearestTravelPick` sits beside `nearestScreenPick` in
`src/domain/star-picking.ts`.

1. **Candidates.**
   - `mapPickCandidates` tags each candidate with `narrative: boolean`. That is
     true for systems in `knownSystemIds` and for the selected system
     (decision 2).
   - The travel candidates are the drawn legs: the selected or context route
     (`layer: "route"`) and the exploration corridors (`layer: "exploration"`),
     each with its journey ID and the points from `travelRouteGeometry`
     (2 for a straight leg, 49 for a curve).
   - Course-change abandoned stubs, turn rings, chevrons and arrowheads are not
     hit targets.
2. **Order for a pointer position.** Let S be today's result,
   `nearestScreenPick` over all star candidates.
   - **T1:** if any narrative star centre is in range, pick S. This is exactly
     today's choice, so a nearer background star still beats a farther
     narrative one, and the WISE 0855-0714 versus Sol case keeps working.
   - **T2:** otherwise, pick the nearest travel line within the line radius,
     unless the pointer is inside a caption box (a caption is a deliberate
     target, so a line never steals it).
   - **T3:** otherwise, pick S, a background star (the current rule).
   - **T4:** otherwise, the caption fallback (the current rule).
   - **Nothing:** deselect (the current rule).

   With no line in range this is exactly today's behaviour. A line can only
   claim pointers that no narrative centre claims. Leg endpoints are
   story-known stars, so the star always wins near an endpoint.

3. **Line distance.** Project each path point with the same `toScreen` used for
   stars, then take the minimum point-to-segment distance in CSS px. Skip a
   segment if either end is behind the camera (projected `z > 1`). The radius
   is 6 px for a fine pointer and 14 px for a coarse one (decision 3), below the
   star radii of 10 and 22 px, so a star near a line keeps its own disk. Ties go
   to the smaller distance, then `route` over `exploration`, then the newer
   arrival.
4. **Cost.** At most about 100 legs × 49 points on `pointermove`. The projected
   polylines are cached and rebuilt only when the camera matrix, the canvas
   bounds or the leg list change, so a move costs about 5 000 segment tests at
   most and no allocation.
5. **Commit.** A T2 hit on `pointerup` calls a new
   `onTravelSelect(id)` (a map selection, which starts a new stack). Zoomed
   cluster mode draws no routes and picks no lines. Neither hover nor a pick
   ever calls the camera controller.
6. **Hover.** On fine pointers, `updateHover` tracks
   `hoveredTravel: { id, x, y } | null`, which is cleared whenever T1 or T3
   wins. The hovered leg's opacity goes to 1 and the tooltip (§6) shows. The
   cursor is a pointer. Coarse pointers have no hover state: a tap opens the
   card, as it does for stars.

## 5. Visuals

- **Exact reuse.** `ExplorationCorridors` renders `TravelRouteSegment` for each
  corridor and deletes its own halo, core and highlight layers. Only a new
  `emphasis` opacity multiplier differs (default 1). Widths, colours, the pulse
  (`TRAVEL_ROUTE_PULSE_SPEED`, departure → arrival), reduced-motion chevrons
  and the ADR-0037 curve and course-change visuals are identical. A shared
  corridor no longer gets a thicker core. Co-travel is shown in the tooltip and
  the card.
- **Age.** Corridors fade by first-arrival order, oldest 0.28 and newest 0.84,
  the same `travelRouteOpacity` (decision 4).
- **In-transit Bob departures** (Maciej's addendum, ADR-0038 decision 8). A Bob
  leg that ends at a transit location joins the layer while no Bob has arrived
  in its destination system under both ceilings. It renders as the
  travel-history in-transit leg: dashed, with an arrowhead and no pulse. A
  completed Bob arrival in that system, once inside the ceilings, supersedes
  it with the usual first-arrival corridor. Its transit stop never counts as
  presence in a system. Co-travellers merge as for any corridor, and its
  tooltip and Journey card say "In transit". An example is Bender's 1.39
  departure from Delta Eridani for Gamma Leporis A, which BE-22 adds.
- **Both visible** (a selected character or an open journey card, with the
  layer on; decision 5):
  - A corridor whose key matches a drawn route leg is skipped, so the leg is
    drawn once, in the route's own age opacity. There is no doubled brightness
    and no two pulses out of phase.
  - Other corridors use `emphasis = 0.45` and keep their pulses. Draw order
    stays exploration (`renderOrder` −3) under the route (−2).
- **Journey card open** (decision 6): the selected leg is drawn at full opacity
  with its pulse. The anchor character's other legs are drawn as context, as if
  that character were selected. The camera does not move.
- **GPU budget.**
  - A travelled segment is four `Line2` meshes, one draw call each, plus two
    chevron meshes when reduced motion is on. That is about 52 draw calls today
    and about 360 at 90 corridors, all with very few vertices.
  - The per-segment `useFrame` moves to one parent `useFrame` that advances
    every pulse material: one uniform write per leg per frame.
  - `tests/performance` (the travel-selection spec) gains a layer-on scenario
    with about 90 synthetic corridors. If it misses the current frame budget,
    the fallback batches exploration into one `LineSegments2` per beam layer,
    split into three age bands (about 12 draw calls). That trades per-leg pulse
    phase for draw calls and changes nothing else in the visual.

## 6. Tooltip and Journey card

**Tooltip** (fine pointers, the `map-tooltip` style, placed by the pointer):

- the travellers: up to two names, then "+N";
- "Origin → Destination", using the system names projected at the soft ceiling;
- "Chapter 3.70 · 2190" (the arrival), or "In transit";
- "Approximate curved path" when the path is curved;
- "First Bob arrival" or "Notable journey" on exploration corridors.

**Journey card** (`ObjectInspector`, `selection.kind === "travel"`):

1. **Header.** The eyebrow "Journey" and the title "Origin → Destination". The
   breadcrumb (`inspectorBreadcrumbTrail`) gets a single crumb.
2. **Travellers.** `EntityLink`s for the anchor and the co-travellers. Names come
   from the projected world, so a name not yet known at the soft ceiling is
   plain text, as elsewhere.
3. **Route.**
   - From and To: links to each system's narrative star-system location, or to
     the astronomy system if there is none.
   - The straight-line distance, using the canonical separation the star
     tooltip already shows (`formatDistance`, in ly).
   - The `travelRouteNote` text for curved, via, course-change and in-transit
     legs, so a curved path reads "approximate".
4. **When.**
   - "Last seen at [origin location] · Chapter a · date" (the departure stop),
     because the data dates the previous appearance, not the departure itself.
   - "Arrived at [destination location] · Chapter b · date", or "In transit to
     … since Chapter a".
   - Chapter links use `ChapterLink`, so nothing goes past Read through. Dates
     use `displayDate`, and an undated appearance shows its chapter's date
     (rule (c)).
5. **On the map.** The badges "First Bob arrival in [system]" and "Notable
   journey", where they apply.
6. **Other journeys on this route.** Oldest first: the travellers, the chapter
   link and the date. Each row opens that journey's card (a push). Only
   journeys inside both ceilings are listed (decision 7).

**Spoilers.** Every value comes from the projected histories and world:

- Read through is the hard ceiling.
- Viewed at drops later stops before any leg exists.
- Moving Viewed at earlier than the arrival makes the journey ineligible, so it
  is pruned from the stack with the shared announcement. The map line
  disappears at the same moment.
- The card has no description, so rule (f) does not arise.

**Other entry points** (decision 8):

- A Travel history row whose stop ends a leg gets a small "Journey" link
  (technical design §10: selection must not depend only on precise 3D
  picking).
- Star-system Chronicle arrival and departure entries (D7) link to the same
  ID.
- Journeys are not searchable and are not browser rows.

## 7. Not changing

- Chapter data, the schema, extraction rules, the leg and corridor rules,
  `notable_journey`, the ADR-0037 geometry and camera framing.
- Star picking when no line is in range, and the layer toggle and its
  persistence.

## 8. Tests (implementation)

- **Unit:** `travelLegId` and `resolveJourney` (co-travellers, corridor
  representative, in-transit, eligibility at both ceilings), and
  `nearestTravelPick` (distance, behind-camera clipping, ties).
- **Tier order:** a narrative star beats a line, a line beats a background star,
  and a caption box beats a line.
- **Component:** the Journey card's links, Back and Forward through a journey,
  and pruning when Viewed at moves earlier.
- **e2e (Chromium first):** hover tooltip, a click opens the card with no
  camera change, a star near a line still picks, a coarse tap opens the card,
  and the exploration presentation hook reports pulses.
- **Final:** one full 3-browser e2e run plus CSP before review.

## 9. Decisions (accepted 1 December 2026: all (a))

1. **Travel as an entity.** (a) A derived, selectable journey (`travel`
   selection kind, synthetic ID, no data change); (b) a first-class `travel`
   entity in chapter data; (c) no card, only a tooltip and a link to the
   character. **Recommend (a).**
2. **What counts as a "narrative star" for priority.** (a) Every story-known
   (captioned) system plus the selected one; (b) only systems active in the
   current chapter (ringed). **Recommend (a).** Every leg endpoint is
   story-known, and (b) would let a line beat a captioned star.
3. **Line hit tolerance.** (a) 6 px fine and 14 px coarse, smaller than the star
   disks; (b) the same as stars (10 and 22 px). **Recommend (a).**
4. **Exploration age fade.** (a) The exact beam, including the age fade by
   first-arrival order; (b) the exact beam at one even weight. **Recommend
   (a).**
5. **Exploration and a selected route together.** (a) Skip the corridors under
   the route, and mute the rest to 45% with their pulses running; (b) the same,
   but freeze the muted pulses; (c) no muting. **Recommend (a).**
6. **The map while a Journey card is open.** (a) The selected leg at full
   strength plus the anchor traveller's other legs as context, with no camera
   move; (b) only the selected leg. **Recommend (a).**
7. **"Other journeys on this route" at the soft ceiling.** (a) Hide later ones,
   like the map and the Travel history; (b) show them dimmed below a divider,
   like the Chronicle. **Recommend (a).**
8. **Entry points besides the map.** (a) Travel history rows and star-system
   Chronicle arrival and departure entries link to the Journey card, with no
   search; (b) the map only; (c) also make journeys searchable. **Recommend
   (a).**
