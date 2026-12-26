# BOB-20261226-H7K3NP: reduced motion, info card, history and As of (ADR-0045 task 8)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

During playback, As of and the info card follow the playhead. With reduced
motion, the map shows one still frame per animation point instead of glides,
lane draw-ins and bursts. Playback adds no browser-history entry per change,
and Back during playback stops playback and then goes back.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. Work is on branch
`bob-20261226-playback-asof-history`, stacked on the task 7 review-fix head
`661edd8`. No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 8 of the breakdown, §6,
  §7 and §8.
- `../implementation-plan.md`, elapsed-time playback tasks.
- `BOB-20261226-X84E5J-playback-map-animation.md`, reduced motion deferred
  from task 7.
- `BOB-20261226-TMSRZK-playback-desktop-range.md`, As of following deferred
  from task 4.

## Scope

- Reduced-motion still frames in the map animation layers.
- As of follows the playhead during playback and stays at OUT after the end.
- The desktop inspector and the phone peek sheet follow the linked date point.
- History behaviour during and after playback.
- Pausing on a card click or map click mid-play.

## Out of scope

- Spoiler audit, performance measurement and full multi-browser e2e (task 9).
- Landing and deploy.

## Acceptance criteria (from the ADR task 8 row)

1. One still frame per animation point with reduced motion.
2. The card follows the linked date point on desktop and the phone peek sheet.
3. The card stays on the playhead's date card when paused or stopped, OUT at
   the end.
4. Card updates are throttled.
5. No history entry per change.
6. Back stops playback, then goes back.

## Decisions

- As of moved by playback is acknowledged by the controller, so it does not
  count as a manual As of change and does not stop playback.
- On the phone, playback started from a date card keeps the sheet closed, as
  task 6 decided (ADR §3). Playback started any other way opens the sheet at
  peek. This reconciles task 6 with §8.
- The card keeps its cyan following outline while paused. The outline is
  removed when playback stops or ends, as §8 says for stopped or ended.
- Any browser history pop during playback (Back or Forward) stops playback
  first.
- If the reader navigates away from the followed card while paused, through a
  card link or a map marker, the followed card is dropped and no history entry
  is added for it.
- A reduced-motion change while paused or ended applies at the next animation
  point reached, including after a step.
- The dev hook `__bobPlaybackMap` reports `reducedMotion` and
  `sampledPosition`, the chain position the layers draw.

## Conflicts

- Phone sheet: task 6 closes the sheet when playback starts from a date card,
  while §8 says the sheet opens at peek. Resolved as in Decisions.
- Existing e2e tests from tasks 5 and 6 assumed the card and sheet stay put
  during playback and that the phone pill stays tappable. They were updated to
  the task 8 behaviour: the chip pauses when the peek sheet covers the pill,
  the sheet opened by playback is at peek, and card stepping happens while
  paused.

## Manual browser test checklist (for Maciej)

Desktop, window at least 1200 px wide:

1. Set Read through to the end of book 2, switch to Date mode and press Play.
   The As-of badge gets a cyan outline and its date moves forward with
   playback. The inspector shows a date card with a cyan outline, and the card
   changes as playback passes date points.
2. Click the card while playing. Playback pauses. The card stays on the date
   card of the point where it stopped.
3. Resume, then press the browser Back button. Playback stops and the page
   goes back one step.
4. Let playback finish. As of stays at the end of the range (OUT, or Read
   through without a range). The inspector shows that date card without the
   cyan outline, and it behaves as a normal date card.
5. Press Back after the end. If the card shown differs from the card open
   before playback, Back returns to that earlier card. Browser history has no
   extra entries for the intermediate cards.
6. Turn on reduced motion in the operating system, reload and press Play.
   Ships do not glide, lanes appear whole instead of drawing in, and bursts
   appear as steady rings. The picture changes in steps, one per animation
   point. Play, Pause and the step buttons work as before.

Phone, or phone emulation at 390x844:

7. In Date mode, tap the Play pill. The date-card sheet opens at peek with the
   cyan outline, and the As-of pill is outlined cyan. The status chip above
   the sheet pauses and resumes.
8. Close the sheet during playback. It stays closed, and the chip shows the
   date.
9. Open a date card and tap Play from here. The sheet closes and stays closed.
10. With reduced motion on, play on the phone. The map changes in still steps.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/playback-asof-history.spec.ts` and the other
  playback specs
- `npx prettier --check`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from task 7 review-fix head `661edd8`.
  Implemented reduced-motion still frames, As of and card following, and the
  history behaviour.

- 2026-12-26: Merged `origin/master` (`a27c830`) into the branch. Removed
  temporary `playwright.t8.config.ts`.
- 2026-12-26: Diagnosed and resolved all 5 failing e2e tests from the earlier
  run (`t8-e2e2.log`):
  - **Code regressions fixed:**
    1. Landscape phone (`844x390`): the right-hand detail drawer opened by
       task 8 covered the bottom-right status chip. Updated `phoneChipInSheet`
       in `src/App.tsx` to place the active toggle chip in the sheet header
       whenever `sideDrawer` is true (as well as `sheetSnap === "full"`),
       only while `playing` or `paused` so the static `Finished` chip stays
       visible after playback ends.
    2. `DetailSheet` card-click capture: `onClickCapture` was on the outer
       sheet wrapper, so tapping the sheet grabber, Close button, or in-sheet
       toggle chip paused/double-toggled playback. Moved `onClickCapture` to
       `.sheet-body` in `src/components/DetailSheet.tsx`.
  - **E2E expectations updated for ADR-0045 §8:**
    3. Desktop `Play to here sets OUT, and ends on the wrong side swap`
       (`tests/e2e/playback-date-card.spec.ts`): because the card now follows
       the playhead during playback, pausing after `Play from here` at point 3
       could land at point 4, making 2 Next steps land on point 6 instead of 5.
       Updated to open point 5 directly from the track before clicking
       `Play to here`.
    4. Phone `a new range from a date card replaces the old one`
       (`tests/e2e/playback-date-card.spec.ts`): because As of now moves forward
       with the playhead after `Play to here` at the earlier point, the card
       opened at or past `earlier`, so stepping Next moved away from it.
       Updated to pause if still playing and step in the direction of `earlier`.
    5. Phone `pauses and resumes with the chip while the date-card sheet is
       open` and `ends at Read through and offers Replay`
       (`tests/e2e/playback-phone.spec.ts`): fixed the snap-cycle loop guard
       (`snap !== "full"`) and closed the peek sheet (which stays on OUT per
       ADR-0045 §8) to tap the `Replay` pill underneath instead of tapping the
       static `Finished` chip.
- 2026-12-26: Extracted `stepReducedMotion` to `src/playback/reduced-motion.ts`
  and added unit/component tests in `tests/unit/playback-reduced-motion.test.ts`
  (4 tests) and `tests/component/PlaybackTask8.test.tsx` (4 tests).
- 2026-12-26: Verified: `npm run typecheck` (17.8 s), `npm run lint` (7.8 s,
  0 errors, 2 known fast-refresh warnings), Prettier check on all changed files,
  `python3 scripts/tasks.py check` (174 tasks, 47 ADRs), `git diff --check`,
  full unit suite `npm run test` (108 files, 1380 tests passed in 157 s), and
  Chromium playback e2e across all 5 playback specs (24 tests passed in 206 s;
  no `@smoke` tags exist on `origin/master` yet).

- 2026-12-26: Review of `d4568ba` asked for fixes.
  - P1: after a normal end, As of, the card and the desktop playhead follow
    the engine As of, which is OUT (the range OUT, otherwise Read through).
    The snapshot now exposes `asOfDatePoint`. The last animation point can be
    linked to an earlier date, for example August 2133 when OUT is August 2144.
  - The desktop date-card test now waits for `ended` and asserts the card,
    As of and playhead are OUT. The earlier 24/24 pass of that test was a
    timing window: just after Play to here the card was still the OUT card,
    and playback then moved it to the earlier linked date. Three solo reruns
    of the date-card spec on `d4568ba` failed at that assertion.
  - P2: a date-card action records a phone card start only when playback is
    not already playing or paused, and the flag is cleared when playback ends
    or stops. Covered by `tests/component/PhoneCardStartSheet.test.tsx`.
  - ADR-0045 §8 now says the peek opening does not apply to date-card starts,
    which §3 closes. This records the approved behaviour.
  - The As-of pill following state is only a CSS outline, so the class
    assertion was left as it is.
  - Checks: typecheck 21.2 s; lint 9.4 s, 0 errors and 2 known warnings;
    Prettier on changed files; tasks check; `git diff --check`. Full unit
    suite rerun: 109 files, 1382 tests passed in 229 s. An earlier unit run
    under the landing load failed 2 App tests (a 5 s timeout and a history
    reload assertion); the rerun passed. Chromium playback specs: 24 passed
    in 257 s. An earlier playback run failed "card and As of follow playback,
    history gets no entry per change" after 49.8 s, with history length 3
    instead of 2; the same spec then passed twice (15.0 s and 11.7 s), and
    the full playback rerun passed. Date-card spec twice: 5 passed in 142 s
    and 5 passed in 160 s.

- 2026-12-26: The manager approved task 8 at 08ab501 (ask-qoevur). Folded in
  the history test fix: "card and As of follow playback, history gets no entry
  per change" now seeds Read through 4.67, so at 4x playback is still running
  when the history length is checked. At 2.20 there are only 9 points and
  playback ends in about 2.4 s, so under load the end commit could add the one
  history entry allowed when playback stops. The spec passed 3 solo Chromium
  runs (6 tests each, 83 s, 79 s and 78 s). Prettier, lint (0 errors, 2 known
  warnings) and python3 scripts/tasks.py check passed.
