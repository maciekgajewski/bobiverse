# BOB-20261202-XXR0DP: Mobile "As of" selector

Status: In progress
Phase: 3 (character histories and travel tools)
Last updated: 2026-12-02

## Objective and user-visible outcome

Below the 1200px simultaneous-layout breakpoint the map gets an **As of** pill,
a 44px capsule left of **Search** that reads "AS OF" over the current chapter
(`Chapter 1.12`) or a short story date (`17 Aug 2133`). Tapping it opens a
touch picker built on the Read-through picker shell (a bottom sheet in
portrait, a right-hand drawer in landscape) where the reader can look back at
any chapter or story date they have already read. The phone menu loses its
Chapter/Date toggle and its **Timeline and progress** panel. Desktop is
unchanged.

## Authorization

Maciej approved the mobile As-of selector proposal on 2 December 2026, relayed
by the Piotr Developer Manager, who asked for the implementation on review
branch `bob-20261202-mobile-as-of` from origin/master `fe3d9c5`, with no data
changes, no deploy and no landing.

## Binding references

- `../design-principles.md` §2.3–§2.5 (spoiler ceilings: As of never exceeds
  Read through)
- `../technical-design.md` §10 (layout composition)
- `tasks/BOB-20261114-CTS3FN-read-through-drives-view.md` (Read through
  confirmation)
- `tasks/BOB-20261114-H960PW-mobile-snap-sheet.md` (compact panels)
- Design note: "Mobile As-of selector" proposal and mocks (Designer)

## Scope

- `AsOfPill` and `AsOfPicker` (`src/components/AsOfPicker.tsx`) and the pure
  labels in `src/narrative/as-of-view.ts`; `formatNarrativeDateShort`.
- Pill: compact only (`max-width: 1199px`), hidden while the picker, the menu
  or a non-inspector compact panel is open; a static label without a chevron
  before any Read through.
- Picker: modal dialog with header (current chapter or date, **Inspect ›**),
  one tab per unlocked book plus **Story dates** (vertical list grouped by
  year, each row noting the read chapters that reveal it), quick jumps
  **Latest read** and **Pre-book zero state**, and a footer naming Read through
  with **Change**. Rows exist only up to Read through. Tapping a row applies it
  and closes without opening a card. Escape, Close, the backdrop and browser
  Back close it; focus is trapped and returns to the pill.
- **Change** closes the picker and opens the existing Read-through picker and
  its confirmation; nothing else in the As-of picker can raise Read through.
- Phone menu: Search, Inspect selection, Reset view, What's new, What is this?.
  The compact `TimelineDock` panel and the menu's Chapter/Date toggle are
  removed.

## Out of scope

- Desktop dock, badge or Read-through behaviour.
- Any data, extraction or projection change.

## Acceptance criteria

1. At ≥1200px the map badge, the dock and the Read-through control look and
   behave as before, and no pill is rendered.
2. Below 1200px the pill is 44px tall, sits left of Search on the same row,
   and at 320px leaves at least 18px between Search and Reset view, without
   truncating `Chapter 1.61`.
3. Only chapters up to Read through (and only their story dates) appear in the
   picker; locked chapters are never rendered.
4. Picking a chapter, date or quick jump updates the view, keeps Read through
   and does not open a card. **Inspect ›** opens the card for the current
   chapter or date.
5. **Change** reaches the Read-through picker; picking a later chapter still
   needs confirmation, and Cancel changes nothing.
6. Portrait shows a bottom sheet, landscape (≤500px tall) a right-hand drawer;
   every control is at least 44px tall and nothing overflows at 320px.
7. The phone menu has no Chapter/Date toggle and no Timeline and progress row.

## Validation

The standard fast checks, `tests/unit/as-of-view.test.ts`,
`tests/component/AsOfPicker.test.tsx`, the App and styles tests,
`tests/e2e/mobile-as-of.spec.ts` plus the updated phone, atlas, chapter-links,
chapter-titles, chapter-stepper and back-nav specs, and one full 3-browser e2e
plus CSP run before review.

## Manual test checklist (Maciej)

1. Phone portrait (about 390×844): an **As of · Chapter N ▾** pill sits left of
   Search. Tap it: a bottom sheet lists only the chapters you have read, with
   the current one checked. Tap an earlier chapter: the sheet closes, the map
   moves, no card opens, and Read through is unchanged.
2. Open it again: **Latest read** returns to your Read through chapter;
   **Pre-book zero state** shows the pre-book map. **Story dates** lists dates
   by year; picking one switches the pill to that date.
3. **Inspect ›** opens the card for the shown chapter or date.
4. **Change** in the footer opens the Read-through picker; a later chapter asks
   for confirmation, and Cancel leaves everything as it was.
5. Phone landscape (about 844×390): the picker is a right-hand drawer and the
   footer stays visible.
6. A 320px-wide screen: the pill, Search and Reset view fit on one row with a
   clear gap, and the Latest read button is not clipped.
7. The phone menu shows Search, Inspect selection, Reset view, What's new and
   What is this? only.
8. Desktop (about 1440×900): nothing has changed; the badge's chapter link
   still opens the chapter card.

## Log

### 2026-12-02 (Europe/Warsaw)

- Implementation on `bob-20261202-mobile-as-of` from origin/master `fe3d9c5`.
- Merged origin/master `b03c3ad` (BE-24 data only). Fast checks green; full
  3-browser e2e at `a6b4d44`: 318 passed, 11 skipped, 1 failed (Firefox, the
  320px quick-jump fit). Fixed by dropping the jump icons and letting the chapter
  wrap at ≤359px; `mobile-as-of` and `phone` specs then passed on all three
  browsers (52 passed, 2 skipped). CSP: 3 passed.
