# BOB-20261226-ZFNYY2: phone Play/Pause replay (ADR-0045 task 5)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Add the phone and compact-layout playback controls, driven by the task 3 chain
playback engine and the task 4 playback controller. On compact layouts (below
1200 px) in Date mode, the reader sees a Play/Pause/Replay pill at the bottom
of the map, a status chip above it, and during playback a thin progress strip
under the As-of and Search pills. Once playback has started, the status chip is
a Pause/Play toggle that stays reachable while the date-card sheet is open.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. The manager asked for task 5 to start stacked on the
task 4 head `2ff38dc`. Work is on branch
`bob-20261226-playback-phone-controls`. No landing or deploy is authorized by
this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 5 of the breakdown, §1
  (phone and compact layout, phone status chip as a Pause/Play toggle), §2
  rules 11, 13 and 18, and the conflict notes 3 and 10.
- `../technical-design.md`, elapsed-time playback.
- `BOB-20261226-TMSRZK-playback-desktop-range.md`, task 4 controller.
- `BOB-20261226-S2QYP1-playback-chain-engine.md`, task 3 engine.
- `BOB-20261225-GEAB0E-playback-animation-points.md`, coarse-pointer idle
  build.

## Scope

- Phone Play/Pause/Replay pill, idle status chip and progress strip, in
  portrait and landscape.
- The status chip as a Pause/Play toggle while playing or paused, with a
  44 × 44 px tap target, an accessible name that states the action and date,
  and no `aria-pressed`.
- The toggle stays visible above the date-card sheet at peek and half; at the
  full snap it moves into the sheet under the grab handle.
- "Preparing playback…" on the phone control while the chain is built on first
  Play on coarse-pointer devices.
- Playback stays at 1× on phones; the phone controls never change the speed.
- Phone Chromium e2e at 390x844 and 844x390, including opening the date-card
  sheet during playback, pausing and resuming with the chip.

## Out of scope

- Date-card Play from here / Play to here, and phone ranges set from them
  (task 6).
- Map animation layers (task 7).
- Reduced-motion still frames, the info card and sheet following playback, the
  As-of pill following the playhead, and history (task 8).
- Spoiler audit and performance (task 9).
- Landing and deploy.

## Acceptance criteria (from the ADR task 5 row)

1. Play, pause and replay work on 390x844 and 844x390.
2. Playback ends at Read through.
3. The top status chip is a Pause/Play toggle visible above the date-card
   sheet at every snap, with a 44 × 44 px tap target and an accessible name
   that states the action and date and changes with the state.
4. The same behaviour with reduced motion.
5. The chip shows only dates at or before Read through.
6. Phone e2e, including one that opens the date-card sheet during playback,
   pauses with the chip (the playhead stops) and resumes with the chip (the
   playhead moves on).

## Plan

1. Enable the playback controller on compact layouts in Date mode as well as
   on the wide layout; render the desktop transport only on the wide layout.
2. Add `src/components/PhonePlaybackControls.tsx`: pill, status chip and
   progress strip. Reuse the controller's `playPause`.
3. Keep speed at 1× while the compact layout is active.
4. At the full sheet snap in portrait, render the toggle chip inside the
   detail sheet under the grab handle.
5. Component tests and phone Chromium e2e.

## Decisions

- Phone controls show on compact layouts (below 1200 px) in Date mode, the
  same mode rule as the desktop transport. A wide window with a coarse pointer
  keeps the desktop transport; coarse pointer only decides the idle build.
- The idle chip text follows the settled no-range rule (ADR conflict 3):
  "Play from <As of> to Read through", or "Replay from the start to Read
  through" when As of is at Read through. The idle chip is not a button.
- After playback ends, the chip is not a toggle (ADR §1). It reads
  "Finished · <OUT date>", and the pill reads Replay.
- State changes are announced once through the existing polite selection
  status region.

## Manual browser test checklist (for Maciej)

Use a phone, or a desktop browser with phone emulation (for example 390x844,
touch on). Use a narrow window below 1200 px.

1. Set Read through to a chapter in book 2 or later and switch to Date mode
   (As-of pill, Timeline tab, choose a date). A Play pill appears at the
   bottom centre, with a status chip under the As-of and Search pills that
   reads "Play from <As of> to Read through". The desktop transport is not
   shown.
2. Switch to Chapter mode. The pill and chip disappear. Switch back to Date
   mode.
3. Tap Play. The pill becomes Pause, the chip becomes a cyan toggle reading
   "Playing · <date>", and a thin progress strip under the As-of and Search
   pills fills as playback advances. On a touch device the chip may first say
   "Preparing playback…" briefly. The map itself does not animate yet
   (task 7), and the As-of pill does not move yet (task 8).
4. Tap the chip. Playback pauses, the chip turns gold and reads
   "Paused · <date>", and the pill reads Play. Tap the chip again: playback
   resumes from where it stopped.
5. Tap Pause on the pill, then Play on the pill. Both controls always show
   the same state.
6. While playing, open the As-of pill, go to the Timeline tab and tap
   Inspect on the current date. The date-card sheet opens at half height and
   the chip stays visible above it. Tap the sheet grabber to expand it to
   full height: the toggle chip appears inside the sheet under the grab
   handle. Tap the grabber again for peek: the chip is back on the map above
   the sheet. Pause and resume with the chip at each snap.
7. Let playback run to the end. It stops at Read through, the pill reads
   Replay and the chip reads "Finished · <date>". Tap Replay to play again.
8. While playing, change As of or Read through. Playback stops and the
   controls return to the idle state.
9. Turn the phone to landscape (or use 844x390). The pill and chip sit at the
   bottom right, and the progress strip runs along the bottom edge. Play and
   pause still work.
10. Widen the window to 1200 px or more. The phone controls disappear and the
    desktop transport appears.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/playback-phone.spec.ts`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from task 4 head `2ff38dc`. Wrote the plan.
- 2026-12-26: Added the phone pill, status chip toggle, progress strip and
  the chip inside the full-height sheet. Merged the task 4 review fixes
  (`1620513`) with a normal merge.
- 2026-12-26: Checks: typecheck, lint (only the 2 pre-existing fast-refresh
  warnings), Prettier, tasks check and diff check pass. `npm test`: 1353 of
  1355 passed; the 2 failures were 5000 ms timeouts under load (App.test
  compact object trail, browser startup validation) and passed when rerun
  alone (108 of 108). Chromium phone e2e on port 5193: 7 of 7 passed.
