# BOB-20261226-SECTRA: date-card Play from here / Play to here (ADR-0045 task 6)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Add **Play from here** and **Play to here** to the date card, on the desktop
inspector and the phone date-card sheet. Both start playback at once and set
the matching range end, using the task 3 rules. The card shows IN and OUT
chips for its range ends and a short status line with the range.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. Work is on branch
`bob-20261226-playback-date-card-actions`, stacked on the task 5 head
`4bea641`. No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 6 of the breakdown, §2
  rules 4-8 and 18, §2b and §3.
- `../technical-design.md`, elapsed-time playback.
- `BOB-20261226-S2QYP1-playback-chain-engine.md`, `resolvePlayFromHere` and
  `resolvePlayToHere`.
- `BOB-20261226-ZFNYY2-playback-phone-controls.md`, phone controls.

## Scope

- Play from here / Play to here on desktop and phone date cards.
- Rules 4-8 through the task 3 resolvers: immediate start, setting the
  matching end, swap when the ends cross, Play from here disabled at Read
  through.
- The resulting range is kept for Replay, on desktop and phone. On phones a
  new range from a date card replaces the old one.
- On coarse-pointer devices the chain is built on the first card action,
  behind "Preparing playback…".
- On phones, starting playback from a date card closes the sheet so the map
  is visible (ADR-0045 §3).
- Phone finished chip shows a play icon (manager addition, design note).

## Out of scope

- Map animation layers (task 7).
- As of and the info card following the playhead, reduced motion frames and
  history (task 8).
- Landing and deploy.

## Acceptance criteria (from the ADR task 6 row)

1. Rules 4-8 tested, including swap.
2. Play from here disabled at Read through.
3. Phone range persistence for Replay.
4. A new phone range replaces the old one.

## Decisions

- The actions appear only while playback is available: Date mode with a Read
  through and date points, on desktop and phone.
- Card previous/next moves As of, which stops playback, as any As-of change
  by hand does. The range stays.
- Closing the phone sheet after a card action only hides the sheet; the
  selection and history entries stay, so Back behaves as before.
- The finished phone chip shows a play icon but stays a non-toggle status
  chip; Replay stays on the pill.

## Manual browser test checklist (for Maciej)

Desktop, window at least 1200 px wide:

1. Set Read through to a chapter in book 2 or later, switch to Date mode and
   click a date point on the track. The date card shows **Play from here**
   and **Play to here** under the date title.
2. Press **Play from here**. Playback starts at once, the transport shows
   Pause, a range band appears with IN at this date point and OUT at Read
   through, and the card shows an IN chip and "Playing <date> → <Read
   through date>".
3. Open a later date card and press **Play to here**. OUT moves to that date
   and the card shows an OUT chip.
4. Open a date card before IN and press **Play to here**. The ends swap, so
   the earlier date becomes IN.
5. Open the last date card (at Read through). **Play from here** is disabled;
   **Play to here** still works.
6. Let playback finish, then press Replay range. It replays the range set
   from the card.

Phone, or phone emulation at 390x844:

7. In Date mode, open the As-of pill, choose the Timeline tab and tap
   Inspect. The date-card sheet shows the two buttons, each at least 44 px
   tall.
8. Tap **Play from here**. Playback starts and the sheet closes so the map
   is visible. The phone chip and pill show playback.
9. Let it finish. The chip reads "▶ Finished · <OUT date>" and the pill
   reads Replay. Tap Replay: it replays the range set from the card.
10. Open the date card again. The card shows the IN or OUT chip and the
    range. Choose another date point and tap **Play to here**. The new range
    replaces the old one.
11. On a touch phone, the first card action may briefly show "Preparing
    playback…" while the chain is built.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/playback-date-card.spec.ts`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from task 5 head `4bea641`. Added the
  date-card actions on desktop and the phone sheet.
- 2026-12-26: Added the play icon to the phone finished chip, as the manager
  asked. The chip stays a non-toggle status chip.
- 2026-12-26: Checks: typecheck, lint (only the 2 pre-existing fast-refresh
  warnings), Prettier, tasks check and diff check pass. `npm test`: 1358 of
  1360 passed; the 2 failures were 5000 ms timeouts under load (App.test
  compact object trail, browser startup validation) and passed when rerun
  alone (108 of 108). Full Chromium e2e on port 5196: 170 passed, 4 skipped,
  including the 5 date-card playback tests and the phone playback tests.
