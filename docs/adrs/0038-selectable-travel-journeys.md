# ADR-0038: selectable travel journeys

Status: Proposed
Date: 2026-12-01

## Context

Maciej asked (1 December 2026, relayed by the Piotr Developer Manager, PDM-35)
for travel lines on the map to be clickable: below narrative stars and above
background stars, with a hover tooltip and a click that opens an info card with
the Bob(s), the route and the chapters, all as links. He also asked for the Bob
exploration layer to reuse the travel-history beam and its animation, and
whether this makes travel an entity.

Today travel is not selectable. Legs are derived from appearances
(`projectCharacterTravelHistories`, `characterTravelLegCandidates`,
`characterTravelLegs` in `src/narrative/model.ts`; `bobExplorationCorridors` in
`src/narrative/map-layers.ts`) and drawn as non-raycastable `Line`s in
`src/components/MapScene.tsx`. Appearances are the only travel source
(BOB-20260802-9DD2D7), and ADR-0037 rejected a separate `journeys` dataset.
`SelectionIdentity` (`src/domain/selection.ts`) has four kinds: `narrative`,
`astronomy`, `component` and `chapter`. A chapter is already a selectable,
card-bearing identity that is not in the entity registry. A new selection kind
changes the identity model and how ceilings apply to cards, so it needs an ADR.
Details are in
[`travel-lines-and-exploration.md`](../design/travel-lines-and-exploration.md).

## Decision (proposed)

1. **Travel stays derived. It does not become an entity.** A **journey** is one
   derived leg, selectable through a new `SelectionIdentity` kind
   `{ kind: "travel"; id }`, following the `chapter` precedent. No chapter data,
   schema, extractor rule or entity-registry change is needed.
2. **Stable synthetic ID.** `id` is `<character_id>@<source_chapter>#<appearance_index>`
   of the leg's arrival stop, for example `character:icarus@3.70#2`. A leg is
   already keyed by its arrival (ADR-0037), and a stop at an unmapped `transit`
   location can only end an in-transit leg, so the ID is unique for in-transit
   legs too. An exploration corridor uses its representative leg
   (`corridor.leg` with `character_ids[0]`).
3. **Resolution and ceilings.** The ID resolves only against the current reader
   projection. It is eligible only while that character's
   `characterTravelLegCandidates` (both ceilings applied) still contain a leg
   arriving at that stop. Otherwise it is pruned like any ineligible entry, with
   the shared status announcement. A journey never adds data that the map or the
   Travel history does not already show.
4. **Card routing and history.** `ObjectInspector` gains a Journey card for
   `travel` selections. A map pick starts a new stack, as map selections do. A
   link inside a card pushes, and Back and Forward work unchanged (ADR-0030).
   `isSelectionIdentity` in `src/app-history.ts` accepts the new kind. There are
   still no URLs, hashes or deep links, and nothing is persisted.
5. **No camera move.** Like a chapter, a journey supplies no map-focus target
   (`focusSystemIdForSelection` returns null) and no selection frame.
6. **Picking.** Picking stays screen-space (technical design §8.4), and a tier
   is added. When any narrative (story-known) star centre is in range, today's
   nearest-centre pick wins unchanged. Otherwise, a travel line within a small
   screen-distance radius of its projected path wins, unless the pointer is on
   a caption. Then come background stars and the caption fallback. With no line
   in range, picking is exactly as today. Mesh raycasting stays off for every
   line.
7. **Exploration layer visual.** The exploration layer renders each corridor
   with the travel-history segment (`TravelRouteSegment`: the same widths,
   colours, pulse and reduced-motion chevrons) instead of its own thicker muted
   layers. Only an opacity factor differs.

## Consequences

- Appearances stay the single travel source. Extractor work is zero across the
  214 chapters, and the leg, corridor and in-transit rules stay in one place.
- A journey has no name, description, aliases or mentions. It is not
  searchable, it cannot be an inline `[[…]]` link target, and it gets no
  Chronicle of its own. A Chronicle arrival or departure entry and a Travel
  history row can link to it by the same ID (design §6).
- The ID depends on `appearance_index`. A data edit that reorders appearances
  changes it, but selections live only in session history, which is pruned by
  eligibility, so a stale ID just drops out.
- A new card type and its tests; a picking tier in `MapScene`; and the
  exploration layer swaps its custom layers for the shared segment. The test
  hook `__bobExplorationLayerPresentation` gains pulse and chevron counts.
- If Maciej later wants named, described journeys (for example a battle
  approach with prose), that is a separate decision. It would add an optional
  authored overlay that refers to arrival appearances, not a copy of them.

## Alternatives considered

- **First-class `travel` entity in narrative data (Option B).** Rejected. It
  duplicates appearances, which BOB-20260802-9DD2D7 and ADR-0037 forbid. It
  needs authoring for every existing leg across 214 chapters, plus consistency
  validation against the appearances it restates. Each entity would also need
  its own introduction chapter and story date to meet the ceilings, which
  could disagree with the legs the map draws. Search and inline links, its only
  gains, are not part of the request.
- **Client-derived entity in the projected registry.** Rejected. Synthetic
  entities would appear in the browser groups, search and activity, and they
  would break the rule that the registry holds only authored entities.
- **Tooltip only, or a click that opens the character card.** Rejected. It does
  not meet the request for an info card with route and chapter links, and it
  cannot show co-travellers.
- **Mesh raycast hitboxes (tube or fat-line raycast).** Rejected. Picking moved
  to screen space (BOB-20261115-YM65RA) so that taps are finger-sized and
  predictable. A raycast hitbox would bring back the depth and size problems
  and would need its own priority logic.

## Open decisions

The design doc (§9) lists eight decisions, each with a recommended default.
Decision 1 is this ADR's central choice: (a) a derived `travel` selection
(recommended); (b) a first-class entity; (c) no card.

## Follow-up

Draft task BOB-20261201-8VKETK covers implementation after acceptance. On
acceptance, update `technical-design.md` §8.4 (picking tiers), §10 (selection
kinds) and §12 (travel history and the exploration layer).
