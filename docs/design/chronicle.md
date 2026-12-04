# Chronicle: per-entity history in the inspector (design)

Status: Approved by Maciej on 2026-11-30 (relayed by the Piotr Developer Manager),
with the D7 change recorded in §11
Task: `BOB-20261130-KE9QPJ-chronicle.md`

This is the per-entity **chronicle** that `design-principles.md` §2.6 lists as a
future feature, now requested by Maciej (bug item 4, bobiverse.space v0.9.1). It
proposes a design only; no code.

## 1. Requirements (Maciej, 2026-11-30)

- A **Chronicle** section on the card of every entity type.
- Technology: inception and major updates only. Every other type: the full list of
  entries, each with its in-story date and a chapter link.
- Order by **in-story date**, not chapter order.
- Spoiler-gated by Read through.

## 2. Entity types and data on master `1615e26` (188 chapters, through 3.50)

`NarrativeEntity.entity_type` has seven types: character (138), location (95
introduced plus the zero-state Solar System), organization (18), vessel (26),
technology (43 plus `technology:ami` in zero state), species (3 plus
`species:human`), event (26). Chapters are not entities; the chapter card keeps its
synopsis.

Authored facts available per chapter: `introducing`; `updates` (character 510, of
which `current_state` 506, `aliases` 13, `description` 10, `status_events` 16,
`parent_id` 3; location 166, mostly `state` and `description`, plus `colony_of`,
`possible_colony_target`, `name`; organization 57; vessel 43; technology 92, **all
`description` rewrites**, 2 renames; species 14); `appearances` (667: 188 lead, 479
other); event `participant_ids` (19 events) and `location_id` (25); `mentions` (1048,
464 of them technology); `first_mentioned` on promoted candidates (ADR-0032). The
richest card has about 130 raw facts (Bill, Bob); the median character has 6.

Already derived in `src/narrative/model.ts`: `collectNarrativeActivity` /
`orderNarrativeActivity` (per entity, chapter, date and reasons; the world's copy is
cut at the soft ceiling), `projectCharacterTravelHistories` (appearance stops, cut at
the soft ceiling), `characterAncestors`, `projectedStatusEventFromChapterWrites`,
`narrativeActivityStoryDate` (rule (c)) and `compareNarrativeMoments`.

## 3. Entries per type

The Chronicle is derived, never authored, by one narrative-layer function
`chronicleEntries(corpus, readThrough, entityId)` in a new
`src/narrative/chronicle.ts`. It reads the prepared corpus chapters up to Read
through, as travel histories do (UI code must not rebuild activity itself,
technical design §12).

| Entry kind         | Source                                                                    | Types                                                                                |
| ------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Introduced         | `introducing`, or `first_mentioned` chapter if earlier                    | all                                                                                  |
| State              | `current_state` / `state` write                                           | character, org, vessel, location                                                     |
| Renamed, alias     | `name`, `aliases` writes                                                  | character, species, organization, vessel, location (not technology or event updates) |
| Life status        | `status_events` (died, restored from backup)                              | character                                                                            |
| Lineage            | own `parent_id`; children whose `parent_id` points here                   | character                                                                            |
| Event              | events with it as participant or location (D7)                            | character, location                                                                  |
| Occurrence         | the event's own date, location and participants                           | event                                                                                |
| Settlement         | `colony_of`, `possible_colony_target` changes; reverse for species        | location, species                                                                    |
| Visitors           | appearances and chapter locations here, one entry per chapter listing who | location other than star system                                                      |
| Arrival, departure | interstellar travel legs ending or starting in the system (D7)            | star system                                                                          |
| Mentioned          | `mentions`                                                                | all but technology                                                                   |
| Milestone          | new field, see §4                                                         | technology                                                                           |

`description` rewrites produce no entry: the description is the hard-ceiling fusion
already shown above (rule (f)), and "description revised" tells the reader nothing.

**Text.** Entry text is a fixed template filled from structured fields and entity
names ("Died", "Copy of [Bob]" when ADR-0035's `replicant_of` is set and otherwise
"Child of [X]", "Takes part in [event]", "Visited by [Riker], [Bill]"), with names as links when the current view projects
the target (the inline-link rule). A State entry also shows the authored
`current_state` / `state` sentence of that write. These are original summaries, not
book prose (AGENTS.md), and it is the only free text used. The chapter `title` and
`summary` are not used.

## 4. Technology: inception and major updates

Inception is the Introduced entry, or for zero-state technology a first "Before the
books" entry. **Major updates cannot be expressed today:** all 92 technology updates
are full `description` rewrites, and nothing marks which ones matter (guppi-interface
has 12, vr and roamers 9). Proposal: an optional `milestone` on `technology_update`
only, a short original plain-text label (for example "Version 2 rolled out"), set by
the Extractor when the chapter marks a major change. Present means "major update"
and the label is the entry text. This is a schema change and needs an ADR once
chosen (decision D1).

## 5. Ordering

1. Each entry gets a story date: the update's `effective_date`, an event's or status
   event's own `date`, otherwise its chapter's header `date`. An undated event takes
   its revealing chapter's date (rule (c)) and is marked "dated by chapter".
2. Sort by `compareNarrativeMoments`, with rule (e) precision. Overlapping
   unequal-precision dates (`2185` and `2185-04`) and equal dates fall back to
   canonical chapter order, then a fixed kind order (Introduced, Life status,
   Lineage, Occurrence, Event, State, Renamed, Settlement, Visitors, Mentioned,
   Milestone), then source array index. Because that fallback is not a total order
   by date alone, reuse the deterministic topological ordering of
   `orderNarrativeActivity` rather than `Array.sort` with a partial comparator.
3. Oldest first. (Travel history lists newest first; see D4.)
4. A date shows at its own precision ("2185", "April 2185").

## 6. Gating

- **Hard ceiling:** only facts from chapters at or before Read through exist, so a
  back-dated fact appears only once its chapter is read. Targets not projected are
  plain text.
- **Soft ceiling (D2).** Entries in story time after the soft ceiling: (a) hide
  them, as travel history and current state do; (b) show them below a divider
  "Later, as of Read through" and dimmed (recommended); (c) show them unmarked, like
  the description. (b) fits §2.2 (arrange what you know chronologically) and keeps
  the list stable when a chapter link in it moves the soft ceiling. It conflicts
  with travel history's soft-ceiling cut, which stays as is unless Maciej says
  otherwise. The constitution does not decide this; it needs Maciej.
- An entity not yet existing at the soft ceiling (rule (g)) shows all its entries
  after the divider.

## 7. Placement and travel history

Card order: structural fields, Description, Current state (branch `19c0bf8`), then
**Chronicle**, then Lineage and Travel history for characters, then the map and
astronomy sections. Chronicle is a persisted disclosure like Lineage, collapsed by
default (D5), on every type.

Travel history stays as is (Maciej). To avoid listing each appearance twice (D3):
(a) leave plain appearances out of a character's Chronicle; a State, Event or Life
status entry in a chapter where the character appears notes "at [place]"
(recommended); (b) include every appearance (duplicates travel history); (c) replace
travel history with the Chronicle (rejected by Maciej's decision).

## 8. Chapter links

Each entry's chapter link uses `onChapterSelect`, which on branch `19c0bf8` is
`selectCardChapter`: it pushes one inspector history step, moves the view chapter,
and never changes Read through (ADR-0030 amendment). Back returns to the card with
the Chronicle open. Under D2(a) the entries after the new soft ceiling vanish on
return, a further reason for (b).

## 9. Performance

Compute lazily for the open card only, never inside `generateNarrativeWorld` (whose
tests are already near their budgets). One pass over at most about 230 chapters
collects the entity's facts (about 3,400 raw facts in the whole corpus today), and
ordering is quadratic only in that entity's entries (130 at most). Memoize by
(prepared corpus, Read through, entity). The soft ceiling only moves the divider, so
stepping chapters does not recompute. Budget: under 10 ms per card on piotr, checked
by a unit test against the real corpus.

## 10. Test plan

- Unit (`chronicle.test.ts`, fixtures): each entry kind per type; a fact from a
  chapter after Read through never appears, including a back-dated one; ordering by
  story date across a non-linear chapter; rule (c) undated event; rule (e) `2185`
  against `2185-04`; tie-breaks; technology shows only inception and milestones; no
  entry for description rewrites; divider placement at a chapter and a date soft
  ceiling.
- Real corpus: every entity's Chronicle builds, is deterministic, and is in order;
  timing budget.
- Component: placement after Current state on each type; disclosure persistence;
  link rendering for projected and non-projected targets; the chapter link calls
  `onChapterSelect`.
- App/e2e (one spec, later): Jacques → Chronicle chapter link → Back returns to
  Jacques with the Chronicle intact.

## 11. Decisions (approved by Maciej, 2026-11-30)

Maciej approved D1–D6 as recommended and changed D7, relayed by the Piotr Developer
Manager on 2026-11-30.

- **D1 Technology major updates:** a new `milestone` label on `technology_update`,
  set by the Extractor. It needs its own ADR before the schema changes (§12).
  Rejected: a boolean `major: true`; treating every description rewrite as major.
- **D2 Soft ceiling:** entries after the soft ceiling show below a dimmed divider.
  Rejected: hiding them; showing them unmarked.
- **D3 Appearances for characters:** plain appearances are left out, and other
  entries in that chapter note "at [place]". Rejected: including every appearance;
  replacing travel history.
- **D4 Direction:** oldest first.
- **D5 Default:** collapsed, like Lineage and Travel history.
- **D6 Mentions:** one entry for each mention.
- **D7 Star systems (changed):** a star system's Chronicle shows its own facts, the
  events at the system or at its planets and moons (with "on [planet]"), and
  **notable arrivals and departures** only. It does not list routine visits or
  appearances. An arrival or departure is derived, not authored. It is an
  interstellar leg from `characterTravelLegs` (consecutive travel stops definitely
  ordered and in different mapped star systems) that ends in or starts from the
  system ("[Riker] arrives from [Sol]", "[Bill] leaves for [Epsilon Eridani]").
  Repeat appearances inside the same system are not legs and produce nothing.
  Planets, moons and locales keep the Visitors entry as designed, since D7 covered
  star systems only. The manager confirmed this reading on 2026-11-30.

  As built and approved in review (2026-11-30): arrivals and departures use the
  narrative `star_system` location rather than `characterTravelLegs`, so
  **unmapped star systems** are included and **repeated cross-system trips** are
  each listed (the travel-history route collapsing does not apply). A departure
  carries the matching arrival's chapter and date, and system membership is the
  location tree as of Read through. **Stars** (Sol and every `kind: "star"`)
  follow the same no-visitors rule as star systems, since a stop "at Sol" names
  the star; planets, moons and smaller locations keep their Visitors entries.

## 12. Conflicts surfaced

- Constitution §2.6 and §6 step 6 listed the chronicle as future work; they are
  updated with this change (manager's confirmation, 2026-11-30).
- Under D2(b) the Chronicle and travel history gate differently; see §6.
- Chronicle gating is spoiler semantics, so it is recorded in an ADR before coding,
  together with the D1 `milestone` field.
