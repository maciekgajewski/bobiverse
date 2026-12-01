# BOB-20261130-KE9QPJ: Chronicle section on every entity card

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-01

## Objective and user-visible outcome

Add a **Chronicle** section to the inspector card of every entity type, as designed
in [`../design/chronicle.md`](../design/chronicle.md): the entity's known history
ordered by in-story date, each entry with its date and a chapter link; technology
shows only inception and major updates; nothing past Read through.

Implemented on branch `bob-20261130-chronicle`, reviewed and landed on
2026-12-01 after BOB-20261130-PTEHZH and ADR-0035. The manual test checklist below
remains for Maciej.

## Authorization

Maciej, relayed by the Piotr Developer Manager on 2026-11-30: build the per-entity
chronology now, for every entity type, named "Chronicle", with the technology and
ordering requirements in design §1; design first, reviewed by Maciej before coding.
Maciej approved the design on 2026-11-30, relayed by the manager: D1–D6 as
recommended, D7 changed (star systems: notable arrivals and departures plus
system, planet and moon events, not routine visits or appearances). The manager
then confirmed the D7 reading (planets, moons and smaller locations keep their
per-chapter Visitors entry) and gave the go to implement.

## Binding references

- `../design/chronicle.md`
- `../adrs/0036-technology-milestone-field.md` (the `milestone` field and Chronicle
  gating)
- `../design-principles.md` §1–§3 (two ceilings, rules (a), (c), (e), (f), (g)),
  §2.6
- `../adrs/0026-calendar-precision-narrative-dates.md`,
  `../adrs/0028-backdated-updates.md`, `../adrs/0030-in-app-back-via-browser-history.md`
  (with the chapter-link amendment on branch `19c0bf8`),
  `../adrs/0033-character-life-status.md`, `../adrs/0035-replicant-of-field.md`
- `../technical-design.md` §12 (activity, lineage, travel history, Chronicle)

## What was built

1. `src/narrative/chronicle.ts`:
   - `chronicleEntries(corpus, readThrough, entityId)` builds one index per corpus
     and Read through in a single pass over the zero state and the chapters up to
     Read through, then orders one entity's entries on first request (memoized).
   - `chronicleView(corpus, world, entityId)` splits them at the world's soft
     ceiling with `isKnownAtCeiling` (D2).
   - Entries: Before the books (zero state), First mentioned, Introduced (Inception
     for technology), State (with the authored sentence), Renamed, Also known as,
     Lineage (Copy of / Child of and the reverse; "Copy" when ADR-0035's
     `replicant_of` is present in the data), Life status, event participation, event
     Occurrence, Settlement, Visitors, Arrival and Departure, Mentioned (one per
     chapter mention, D6), Major update (technology `milestone`, D1).
   - Order: story date via `orderNarrativeActivity` (definite moment relations, then
     chapter, date, entry kind, collection order); undated facts take their
     chapter's date and say "(chapter date)".
2. Inspector (`ChronicleSection.tsx`, `ObjectInspector.tsx`): a disclosure after
   Current state on every type and, on character cards, before Lineage and Travel
   history; collapsed by default (D5, persisted as `chronicle` in the shared section
   state); entity names link when the view projects them; chapter links use the
   card's `onChapterSelect`.
3. ADR-0036: optional `milestone` on `technology_update` (schema, data model,
   extraction guide, `updateMetadataKeys`). No chapter data edited; the Extractor
   adds labels later.

## Implementation notes and choices to review

- **Departures** carry the arrival's chapter and date (the leg is only known once
  the next stop is), so "[X] leaves for [Y]" sits at the same moment as the
  matching arrival.
- **Star-system ancestry** is the location tree as of Read through, not as it was at
  the stop's chapter.
- **Unmapped star systems count.** Design §11 D7 cites `characterTravelLegs`, which
  only uses mapped systems and collapses repeated endpoint pairs. The Chronicle uses
  the narrative `star_system` location instead, so arrivals at an unmapped system
  (today only Gamma Leporis A) are listed, and a repeated trip is listed each time.
  Say if mapped-only is wanted.
- **Stars are system-level.** A stop "at Sol" names the star (`kind: "star"`), not
  the Solar System; listing visitors there would bring back the routine visits D7
  removed, so stars list none, like star systems.
- **D3 places** attach to a character's entries only when the entry's date is its
  chapter's date; a back-dated update shows no place.
- **ADR-0035 files.** ADR-0036 needs ADR-0035 to exist for contiguous numbering, so
  this branch carries `docs/adrs/0035-replicant-of-field.md` and its task file,
  byte-identical to branch `bob-20261130-replicant-of-field`; they merge cleanly.
- **Merged with BTD-39 and ADR-0035** (master `e80a045`): on non-character cards
  the order is Description, Current state, Chronicle, then Mapped astronomy and Map
  context; on character cards the Chronicle follows the Overview (with its Current
  state) and precedes Lineage and Travel history. Chronicle chapter links use the
  card chapter handler (`selectCardChapter`), so each is one card history step;
  component and App tests cover both.
- The constitution (`../design-principles.md` §2.5, §2.6, §6 step 6) no longer
  lists the Chronicle as future work (manager's confirmation, 2026-11-30).
- **Event updates** are credited to the chapter that reveals them: a later write
  to an event's date or place moves its occurrence and place entries to that
  chapter, and a participant added later gets an entry from that chapter.

## Out of scope

- Changing travel history, Lineage, current state or the description.
- Year entities, a full-screen chronicle, or the Bob genealogical tree.
- Authoring any chapter data, including `milestone` labels.

## Acceptance criteria

- Every entity type's card shows a Chronicle when it has at least one entry.
- No entry from a chapter after Read through, in any view, including back-dated
  facts.
- Entries are in story-date order with the §5 tie-breaks; technology shows only
  inception and milestones.
- Soft-ceiling behaviour matches D2; following a chapter link and pressing Back
  returns to the card.
- Real-corpus build of every Chronicle under 10 ms per card on piotr.

## Manual test checklist (Maciej)

Use a fresh browser profile or clear site data, then set Read through to the last
chapter unless a step says otherwise.

1. Open **Jacques**. A collapsed **Chronicle** sits after the Overview and before
   Travel history. Open it: entries run oldest first, each with a chapter link and
   a date; plain appearances are not listed, but entries say "at Delta Pavonis".
2. Close and reopen the card and reload the page: the Chronicle stays as you left
   it (open or closed); it is closed on a fresh profile.
3. Pick an earlier chapter in the timeline (for example 2.66). Entries after that
   point move below the divider "Later, as of Read through" and are dimmed.
4. Click a chapter link in the Chronicle. The chapter opens; press Back and Jacques
   returns.
5. Lower Read through to 2.63. Nothing from 2.64 or later appears, including
   back-dated facts revealed later.
6. Open **Delta Pavonis** (the star system): it lists arrivals ("arrives from"),
   departures ("leaves for") and events on its planets ("on Delta Pavonis 4"), and
   no "Visited by" rows.
7. Open **Delta Pavonis 4** (a planet): it lists events, settlement and per-chapter
   "Visited by" rows.
8. Open **Sol** and **Solar System**: neither lists routine visits.
9. Open a technology such as **GUPPI interface**: only "Inception" (no milestones
   exist in the data yet), no mentions.
10. Open an event (Battle for Delta Pavonis), a species (Pav), an organization and a
    vessel: each has a Chronicle with its introduction and mentions.
11. Names in entries are links when the current view shows that entity, plain text
    otherwise; links open that card.
12. On a phone-width window the Chronicle wraps cleanly.

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run data:test`, `npm run data:validate`,
`npm run narrative:validate`, `npm run build`, `git diff --check`. The one e2e spec
in design §10 (Jacques → Chronicle chapter link → Back) is not written yet: full e2e
was off limits on piotr during the test-budgets work, and manual step 4 covers it.

## Documentation and generated artifacts

ADR-0036; `../data-model-definition.md` (schema copy and Technology);
`../technical-design.md` §12; `../chapter-extraction.md` (technology); design §11
note. No generated artifacts.

## Known risks and open decisions

- Long Chronicles (Bob's is the longest) may need grouping later; out of scope
  until seen on a phone.
- The D7 choices (unmapped systems, repeated trips, stars, departure date) were
  approved in review and are recorded in design §11.
