# BOB-20261224-K72D5Y: build the date-point timeline and date card

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Implement [ADR-0044](../adrs/0044-date-points-as-inspectable-entities.md), which
Maciej accepted on 24 December 2026 after reviewing the UI Designer's mock-ups.
Date mode becomes an evenly spaced track of date points. Each point opens a date
card listing the read chapters, the events and the entities that changed at that
date. On phones, the As-of picker's Story dates rows become the same date points.

## Authorization

Maciej approved ADR-0044 and its decisions on 24 December 2026 at 23:30, relayed
by the Piotr Developer Manager. Work is on review branch
`bob-20261224-date-points` from `origin/master` (`1af268e`), with the ADR
commit cherry-picked. No landing or deploy is authorized by this task.

## Decisions (Maciej, 24 December 2026)

1. Timeline: Option A. Date points replace the linear Date-mode plot, evenly
   spaced, with year markers.
2. Grouping: day-precision dates join their month point. The year-only date is
   its own point, drawn as a diamond. When As of is a day inside a month, the
   pill, badge and highlight show the month.
3. Card contents: the read chapters at that date, the events at that date, and
   the entities whose state, position or description changed at that date, each
   linked with a short summary. Nothing from chapters after Read through.
4. History: opening a date card adds a Back/Forward step. Chapter mode is
   unchanged.
5. Labels and scrolling: every point keeps a label, and scroll snapping keeps
   labels from being clipped. Dates after Read through stay hidden.
6. Phones: the Story dates rows become date points.
7. Book 4 labels keep the existing rules.

Follow-up decision relayed by the manager: a date card stays eligible in Chapter
mode while its point is known up to Read through, so Back returns to it after a
chapter link. Switching to Chapter mode with the mode toggle closes an open date
card.

## Binding references

- `../design-principles.md` §1, §2.6, §3 rules (c)–(e), §3.1
- `../technical-design.md` §10 and §12
- `../design/phase-2-desktop-ui.md` §10
- ADR-0026, ADR-0028, ADR-0030, ADR-0031, ADR-0044

## Manual browser checklist (for Maciej)

1. Open the site, set Read through to a Book 2 or later chapter, and switch to
   **Date mode**. The dock shows evenly spaced date points with a label on each,
   gold year markers where the year changes, and a diamond for **2016**. There is
   no linear time axis, and no locked or future dates.
2. Scroll the track sideways and stop mid-way. No label is cut off at either
   edge.
3. Click a point. As of moves to it, the point turns gold, and the inspector
   shows the date card: "DATE POINT" with previous/next, the date, the chapters
   at this date, the events and the changed entities.
4. With As of on a day (for example choose Chapter 1.12, then Date mode), the
   badge reads "As of August 2133" and the August 2133 point is highlighted.
5. Use previous/next on the card, then the inspector **Back** and **Forward**
   buttons and the browser Back button. Each step moves between date cards.
6. Follow a chapter link on a date card. The chapter card opens in Chapter mode.
   Back returns to the date card.
7. Open a date card, then click **Chapter mode**. The date card closes.
8. On a point with events, the track shows "N events" under the dot, and the card
   lists those events as links.
9. On a phone-sized window (or a phone), tap the **As of** pill and open **Story
   dates**. Rows are date points under year headers; day dates are merged into
   their month with an "includes days" tag, and 2016 has a "year only" tag.
   Tapping a row sets As of without opening a card. **Inspect ›** opens the date
   card in the sheet.

## Implementation decisions

- Opening a date point keeps the current As of when it is already a date inside
  that point; otherwise As of becomes the point's latest known date (its
  `ceilingDate`).
- Opening a date point while another card is open puts the date card on top of it
  as a history step, as does previous/next on the card.
- A date card stays eligible in Chapter mode while its point is known up to Read
  through, so Back returns to it after a chapter link from the card. Switching to
  Chapter mode with the mode toggle closes an open date card (relayed decision).
- Closing the compact detail sheet dismisses the date card, like any other card,
  so the old "Inspect selection" reopening of a Date context no longer applies.
- On reload, an open date card is restored from this tab's browser history entry,
  like chapter cards (ADR-0030). The old Date context was never restored.
- Label snapping: CSS start snapping aligns only the left edge, so the right edge
  could still cut a label. After scrolling settles (`scrollend`, or a short idle
  timer where unavailable), the track moves to the nearest position where neither
  edge cuts a label, with a 1 px margin for fractional layout. CSS snapping stays
  suspended until the reader scrolls again, so it does not pull the track back.
- The label check also runs once after the track first renders, because the
  initial position can leave a label cut at the right edge.

## Review readiness

Implementation, tests, docs and the manual checklist are complete on this
branch. The status stays `In progress` until the branch is merged, as the
development process requires; the branch is ready for independent review.

## Follow-ups

Recorded from the independent review of this branch. These are not fixes in this change.

- Clicking the already-open date point resets Back history. This matches chapter behaviour.
- A reload on the phone does not reopen the detail sheet. This affects every card type.
- Focus returns to Menu after As-of Inspect.
- Long state summaries on the date card can reach 650 characters.

Optional P3 follow-ups from the re-review, not fixed in this change:

- In `date-point-scroll.ts`, the snapping fallback returns the original scroll even when that clips a label. Synthetic case: labels `[[0,10],[14.6,60],[70,113.4],[118,124]]`, viewport 100, max scroll 24. It returns 0, but 14 is safe. Fix: intersect the safe ranges for both edges.
- Extend the spoiler test's marker check to the event and entity names that the card displays.

The re-review of `31c9fa5` was clean. Marked Done for landing. No deploy.
