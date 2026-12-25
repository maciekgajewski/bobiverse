# BOB-20261225-Q8M4V2: date card links, clickable info-box dates, and Timeline rename

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Follow-up polish to [ADR-0044](../adrs/0044-date-points-as-inspectable-entities.md)
requested by Maciej on 25 December 2026 after testing `13c47ae` on his phone:

1. Rename the phone As-of picker's **Story dates** tab to **Timeline**.
2. Make every story date shown in an info box (entity, event, chapter, and
   journey cards on both desktop and phone) a clickable link to its date card,
   linking only dates up to Read through (day dates map to their month point;
   year-only dates map to their year point; later or unindexed dates stay plain
   text and leak nothing).
3. Audit and harden the date card's changed-entity links (now under **Other
   events**), with a rerunnable corpus-wide check and desktop + phone UI tests.
4. Rename the date card sections from "Events at this date" to **Important
   events** and from "Changed at this date" to **Other events**.
5. Fix the slow test timeout in `tests/unit/date-points.test.ts` and carry over
   still-relevant open follow-ups from
   `BOB-20261224-K72D5Y-date-points.md`.

## Authorization

Maciej requested these five items on 25 December 2026 at 08:16 CET after trying
`13c47ae` on his phone, relayed by the Piotr Developer Manager. Work is on
branch `bob-20261225-date-links` from `origin/master` (`13c47ae`). No landing,
PR, or deploy is authorized by this task.

## Decisions

- **DateLink component (`src/components/DateLink.tsx`):** shared helper used
  across `ObjectInspector`, `ChronicleSection`, and `JourneyCard`. It resolves
  the date via `datePointForDate(datePoints, date)` where `datePoints` comes
  strictly from `meaningfulNarrativeDateOptions(corpus, readThrough)`. Day
  dates map to their month point; year-only dates map to their year point; any
  date after Read through or without a date point renders as plain text with no
  button and no leaked data.
- **Chapter card date link:** `ChapterContext` renders a button wrapping
  `<time dateTime={detail.date}>` so semantic markup and `aria-label="Date: ..."`
  are preserved while matching the adjacent Location button.
- **History behaviour:** clicking a date link inside a card calls
  `openDatePoint(point, true)`, adding a Back/Forward step the same as clicking
  a date point on the track.
- **Item 3 investigation & hardening:**
  - Model-level audit across all 281 chapters (29,537 date-point cards) and
    3,262 mid-corpus `(readThrough, point, ceiling)` combinations (including
    day-inside-month ceilings) found 0 unlinkable changes and 0 unresolvable
    entity targets.
  - Real phone-viewport Chromium (`390x844`, touch enabled) walkthrough on
    `13c47ae` via As-of -> Story dates -> Inspect -> clicking "Changed at this
    date" links across early, mid, and final date points also resolved every
    link cleanly. The failure Maciej saw on his phone could not be reproduced
    as a link that failed to open; his later screenshot showed what it was (below).
  - **Confirmed root cause (Maciej's phone screenshot):** at Read through 3.76
    on the April 2205 date card, the Changed section rows Bill, Mario, Bart and
    Alpha Centauri showed raw inline markup: [[species:others|Others]],
    [[location:alpha-centauri]], [[character:bill]], [[character:claude]] and
    [[technology:replicant-matrix|replicant matrix]]. The "broken links" were
    these raw references: the summaries were rendered as plain text instead of
    through NarrativeText. The entity links of the rows themselves resolved.
    The NarrativeText rendering fixes it.
  - Coverage added in the review round: the audit asserts that no rendered
    Other events summary shows "[[" at any Read through (and at sampled
    day-inside-month ceilings), and checks this exact April 2205 case at Read
    through 3.76, including that each inline ref resolves. Desktop and phone
    e2e open April 2205 at Read through 3.76, assert no summary shows "[[",
    and click every inline ref, checking the opened card's heading.
  - Fixed `DatePointCard.tsx` rendering `change.summaries` as raw plain text instead of through `<NarrativeText>`, which left inline `[[entity:id]]` references inside state-change summaries unparsed and unclickable (e.g. `[[technology:von-neumann-probe]]` under July 2133 -> Other events -> Bob).
  - Hardened the phone detail sheet (`DetailSheet.tsx`) to reset `.sheet-body`
    `scrollTop = 0` whenever the selected card changes so tapping a link near
    the bottom of a long date card always shows the top of the newly opened
    card immediately.
  - Added a rerunnable corpus-wide audit
    (`npx vitest run tests/unit/date-point-links-audit.test.ts`) and UI-level
    desktop + phone e2e link-resolution checks in `tests/e2e/date-points.spec.ts`.
- **Slow test fix:** raised the timeout on `"lists on a card only chapters,
  events and changes from chapters up to Read through"` in
  `tests/unit/date-points.test.ts` to `30_000` ms (matching its neighbour test)
  without reducing corpus coverage.

## Review fixes (independent review of e680826)

- **Date links that switch mode keep Back.** Each inspector history entry now
  records the view it was shown in (mode, viewed chapter, As of). When a date
  link opens a date card, earlier entries stay in history if they can be
  restored in their own view, even if the new Date-mode view would not allow
  them: a chapter card (only eligible in Chapter mode) and a journey that is
  not visible at the new As of. Back and Forward, including the browser
  buttons, restore the card together with the view it was shown in. This
  applies to every date-link origin: chapter cards, entity and event cards,
  journey cards, and the Chronicle. Side effect: Back from a chapter card that
  was opened through a chapter link on a date card now also returns to Date
  mode, which makes both directions consistent. The recorded views live in
  memory only; after a reload the stack is restored as before, without views.
  Only steps to or from a date card restore the stored view. Other Back/Forward
  steps leave reader progress unchanged, and pushes other than a date card still
  prune entries the new view no longer allows, so existing chapter-link pruning
  (for example a journey card whose own chapter link rewinds the view) is unchanged.
- **Current state "as of" line.** In Date mode the date under Current state is
  a date link (day dates open their month point). In Chapter mode the line
  names the chapter and stays plain text.
- **Year-only dates.** A year-only date that is not itself a point but whose
  year has visible month points (for example birth years 2133 and 2145) links
  to the earliest date point in that year visible at the current Read through.
  It stays plain only when that year has no visible point. Chapter card dates
  use the same rule.
- **Firefox date-point click bug (`DatePointTrack.tsx`).** While verifying the
  April 2205 desktop e2e test in Firefox, clicking a date point button after
  `settle()` had nudged the track off a snap point (setting
  `scrollSnapType = "none"` ) was silently dropped. Root cause: `resumeSnap` was
  attached to `pointerdown` (and `touchstart`) on the viewport, so pressing a
  button re-enabled `scroll-snap-type: x mandatory` between `pointerdown` and
  `pointerup`; Firefox immediately snapped the track sideways, landing
  `pointerup` on a neighbouring button and firing `click` on the `<ol>` instead
  of the button. Fix: only resume snapping on `pointerdown` when
  `event.target === box` (scrollbar drag), and use `touchmove` instead of
  `touchstart` for touch scrolling. Added a component regression test in
  `tests/component/DatePointTrack.test.tsx` and verified with Firefox
  `--repeat-each=5` on `tests/e2e/date-points.spec.ts`.
- **Audit gaps.** The corpus audit also checks inline [[entity:id]] references
  inside Other events summaries and requires every reference that renders as a
  link to resolve. The desktop and phone e2e link checks compare the opened
  card's heading with the clicked link's text.

## Binding references

- `../design-principles.md` §1, §2.6, §3 rules (c)–(e), §3.1
- `../technical-design.md` §10 and §12
- `../adrs/0044-date-points-as-inspectable-entities.md`
- `BOB-20261224-K72D5Y-date-points.md`

## Manual browser checklist (for Maciej)

### Desktop
1. Open an entity card (for example **Bob**), an event card, a chapter card, and
   a journey card. Confirm that story dates shown in the card (recency line,
   Birth date, Died/Restored, Last seen, Story date, Chronicle entries, travel
   stops, chapter date, journey dates) are clickable links when at or before
   Read through, and stay plain text when not on the timeline (such as a
   pre-book birth year).
2. Click a date link on **Bob**'s card. Confirm the date card opens (day dates
   open their month point; **2016** opens the year point) and Back returns to
   **Bob**, Forward returns to the date card.
3. On a date card, confirm the section headings read **Chapters at this date**,
   **Important events**, and **Other events** (no "Events at this date" or
   "Changed at this date").
4. Click several links under **Important events** and **Other events** and
   confirm each opens the target card and Back returns to the date card.

### Phone (390×844 or device)
5. Tap the **As of** pill. Confirm the dates tab is named **Timeline** (not
   "Story dates").
6. Pick a date row in **Timeline**, tap **Inspect ›**, scroll down to **Other
   events**, and tap several entity links. Confirm the sheet scrolls to the top
   of the opened entity card and Back returns to the date card.
7. Inside an entity card in the phone sheet, tap a date link. Confirm the date
   card opens in the sheet and Back returns to the entity card.

### Review fixes
8. In **Chapter mode**, open the Book 1 Chapter 1 card and click **2016**. The
   2016 date card opens in Date mode and **Back** is enabled. Click Back: the
   chapter card returns and the view is back in Chapter mode. Forward returns
   to 2016 in Date mode.
9. In Chapter mode, open a journey card (Bob, Travel history, Journey) and
   click one of its dates. Back returns to the journey card in Chapter mode.
10. In Date mode, open an entity card and look under **Current state**: the
    "as of <date>" date is a link that opens its date card. In Chapter mode it
    reads "as of Chapter X" and is plain text.
11. Find a character whose birth date is a year such as **2145** while that
    year has month points. The birth year is a link to the earliest point in
    that year.
12. Open a journey card, follow one of its chapter links that rewinds the view,
    then Back: the earlier card returns and the rewound view stays as it was.

## Review readiness

Implementation, audit, tests, docs, and manual checklist are in place on
`bob-20261225-date-links`. Status stays `In progress` until merged.

## Follow-ups

Carried over from `BOB-20261224-K72D5Y-date-points.md` (still open, not part of
this change):

- Clicking the already-open date point resets Back history (matches chapter
  behaviour).
- A reload on the phone does not reopen the detail sheet (affects every card
  type).
- Focus returns to Menu after As-of Inspect.
- Long state summaries on the date card can reach 650 characters.
- In `date-point-scroll.ts`, the snapping fallback can return the original
  scroll even when a safe range exists (intersect safe ranges for both edges).
- Extend the spoiler test's marker check to the event and entity names that the
  date card displays.

The re-review of `328f248` was clean. Marked Done for landing. No deploy.
