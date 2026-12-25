# BOB-20261225-HTEP71: date-links history follow-up fixes

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Fix three P3 review follow-ups from the re-review of `328f248`
(`BOB-20261225-Q8M4V2-date-card-links-and-timeline-rename.md`):

1. Browser Back to the empty map, then Forward twice, reopens the 2016 date
   card in Chapter mode instead of Date mode.
2. Chapter card, date link, entity link, then `history.go(-2)` leaves the
   inspector empty.
3. The corpus-wide raw-`[[` audit check rebuilds the summary text in a test
   helper instead of checking the real rendered card.

Also simplify the history-view addition where that does not change behaviour,
including the browser Back and Forward buttons.

## Authorization

Relayed by the Piotr Developer Manager on 25 December 2026 after the clean
re-review of `328f248`: land and LAN-deploy the date-links work first, then fix
these three P3s on a new follow-up branch. The follow-up needs review and
landing, and no deploy. Work is on branch `bob-20261225-history-followup` from
`origin/master` (`ea687d3`).

## Scope

In scope: inspector history view restoration in `src/App.tsx`, the two e2e
round trips, the rendered-card audit, and notes in ADR-0044 where the restore
rule changes.

Out of scope: new date-link features, landing, and deploy.

## Decisions

- **(a) Base entry keeps forward views.** Reaching the base entry (no card)
  through browser Back used to replace the inspector history with the empty
  history, which dropped the recorded views of the forward entries. It now
  keeps the stack and its views and only sets the index to -1, so Forward
  restores each card in the view it was shown in.
- **(b) Jumps that cross a date card restore the destination view.**
  `restoreHistoryView` restored the stored view only when the step started or
  ended on a date card. A `history.go(-2)` from an entity card opened from a
  date card back to the chapter card skips the date card, so the chapter card
  stayed in Date mode and was not shown. The stored view is now restored when
  any entry from the start index through the destination index, both included,
  is a date card. Steps that do not touch a date card still leave reader
  progress unchanged, so a chapter link that rewinds the view keeps that
  behaviour.
- **(c) The audit renders the real date card.** The raw-`[[` check renders
  `DatePointCard` with the same props `ObjectInspector` passes it, for every
  date point at every Read through, at the sampled day-inside-month ceilings,
  and for April 2205 at Read through 3.76. It reads the rendered text from the
  DOM. Only cards whose summaries contain `[[` or fail to parse are rendered,
  because raw markup can only reach the card through such a summary. The date
  card is the only card that showed raw summary markup; the other info boxes
  render their prose through `NarrativeText`.
- **Simplification.** The unused optional view argument of
  `rootInspectorHistory` and a redundant fallback when recording views after a
  push were removed. Behaviour is unchanged.

## Review fixes (independent review of 866aebd)

The review was clean and asked for two P3 fixes before landing:

- **Forward from the base entry restores the destination view.** After
  chapter card, date link, `history.go(-2)` to the empty map, the base entry
  kept Date mode. The next Forward landed on the chapter entry, which is not
  a date card and has no date card before it, so the view was not restored
  and the inspector stayed empty in Date mode. Any Forward step that leaves
  the base entry (index -1) now restores the destination entry's view. Added
  an e2e for this round trip; it fails on 866aebd and passes with the fix.
  ADR-0044 records the added case.
- **Audit render filter includes names.** The filter that decides which date
  cards to render only looked at change summaries. It now also renders a card
  when an event name or a change name contains `[[`, because the card shows
  those names as written. Mutation check: prefixing `[[` to the displayed
  event names, and separately to event and change names, makes the audit
  fail. In the current corpus no event or change name contains `[[`, so the
  same mutations also failed with the old filter, because those cards were
  already rendered for their summaries.
- **Reuse.** The audit builds each date card's data once per point and uses
  it for both the rendered-card check and the link checks.

## Acceptance criteria

- Browser Back to the empty map and Forward twice reopen the 2016 date card in
  Date mode, covered by e2e.
- `history.go(-2)` after chapter card, date link and entity link returns to the
  chapter card in Chapter mode, covered by e2e.
- The corpus audit checks the rendered date card text for raw `[[`.
- Existing Back/Forward behaviour, including browser buttons, stays correct.
- `npm run validate`, the full three-browser e2e and CSP pass.

## Validation

- `python3 scripts/tasks.py check`
- `npm run validate`
- `npx vitest run tests/unit/date-point-links-audit.test.ts`
- Full Playwright e2e on Chromium, Firefox and WebKit, and the CSP suite.

## Binding references

- `../adrs/0044-date-points-as-inspectable-entities.md`
- `../technical-design.md`
- `BOB-20261225-Q8M4V2-date-card-links-and-timeline-rename.md`

## Manual browser checklist (for Maciej)

1. Desktop, Chapter mode, Read through at least Chapter 1.30: open the Book 1
   Chapter 1 card and click **2016**. The 2016 date card opens in Date mode.
2. Press the browser Back button twice, until the map has no card. Press the
   browser Forward button twice. The chapter card returns in Chapter mode, then
   the 2016 date card returns in Date mode.
3. Open the Book 1 Chapter 1 card, click **2016**, then click an event or
   entity under **Important events** or **Other events**. Use the browser Back
   button twice, or otherwise jump back two steps. The chapter card returns in
   Chapter mode, not an empty inspector.
4. Press the browser Forward button twice. The entity card returns in Date
   mode.
5. On the 2016 date card and on April 2205 at Read through 3.76, the Other
   events summaries show names as links, never raw `[[...]]` text.
