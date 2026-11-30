# BOB-20261130-KE9QPJ: Chronicle section on every entity card

Status: Ready
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-11-30

## Objective and user-visible outcome

Add a **Chronicle** section to the inspector card of every entity type, as designed
in [`../design/chronicle.md`](../design/chronicle.md): the entity's known history
ordered by in-story date, each entry with its date and a chapter link; technology
shows only inception and major updates; nothing past Read through.

Maciej approved the design with decisions D1–D7 (design §11, with D7 changed to
notable arrivals and departures for star systems). Ready means specified, not
started. Coding starts only after `BOB-20261130-5RGHB8-replicant-of-field.md`
(ADR-0035) lands and the manager gives the go.

## Authorization

Maciej, relayed by the Piotr Developer Manager on 2026-11-30: build the per-entity
chronology now, for every entity type, named "Chronicle", with the technology and
ordering requirements in design §1; design first, reviewed by Maciej before coding.
Maciej approved the design on 2026-11-30, relayed by the manager: D1–D6 as
recommended, D7 changed (star systems: notable arrivals and departures plus
system, planet and moon events, not routine visits or appearances).

## Binding references

- `../design/chronicle.md`
- `../design-principles.md` §1–§3 (two ceilings, rules (a), (c), (e), (f), (g)),
  §2.6
- `../adrs/0026-calendar-precision-narrative-dates.md`,
  `../adrs/0028-backdated-updates.md`, `../adrs/0030-in-app-back-via-browser-history.md`
  (with the chapter-link amendment on branch `19c0bf8`),
  `../adrs/0033-character-life-status.md`, `../adrs/0035-replicant-of-field.md`
- `../technical-design.md` §12 (activity, lineage, travel history)

## In scope

1. `src/narrative/chronicle.ts`: `chronicleEntries(corpus, readThrough, entityId)`
   per design §3–§5, memoized, with entries after the soft ceiling below a dimmed
   divider (D2), oldest first (D4), every mention as an entry (D6), plain character
   appearances omitted with "at [place]" context (D3), and star-system arrivals and
   departures from interstellar legs plus system, planet and moon events (D7).
2. Inspector: Chronicle disclosure after Current state on every type (§7),
   collapsed by default (D5), entry templates, links and chapter links through
   `onChapterSelect`.
3. D1: an ADR (with item 4) and the optional `milestone` label on
   `technology_update`; the Extractor fills it in a separate data-only change.
4. An ADR recording the Chronicle's gating; update technical design §12, the
   constitution's §2.6 and §6 wording (with Maciej), and `docs/design/README.md`.

## Out of scope

- Changing travel history, Lineage, current state or the description.
- Year entities, a full-screen chronicle, or the Bob genealogical tree.
- Authoring any chapter data.

## Acceptance criteria

- Every entity type's card shows a Chronicle when it has at least one entry.
- No entry from a chapter after Read through, in any view, including back-dated
  facts.
- Entries are in story-date order with the §5 tie-breaks; technology shows only
  inception and milestones.
- Soft-ceiling behaviour matches D2; following a chapter link and pressing Back
  returns to the card.
- Real-corpus build of every Chronicle under 10 ms per card on piotr.

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run data:test`, `npm run narrative:validate`,
`npm run build`, `git diff --check`, and the one e2e spec in design §10.

## Documentation and generated artifacts

As in scope item 4. No generated artifacts.

## Known risks and open decisions

- The D7 reading for planets, moons and locales (Visitors kept) awaits the
  manager's confirmation (design §11).
- Depends on ADR-0035 landing first.
- The real-corpus timing test must not join the slow corpus-scan tests; keep it to
  one Chronicle pass per entity.
- Long Chronicles (about 130 entries for Bill) may need grouping later; out of scope
  until seen on a phone.
