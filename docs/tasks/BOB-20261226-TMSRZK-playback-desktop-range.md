# BOB-20261226-TMSRZK: desktop transport bar and range tool (ADR-0045 task 4)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Add the desktop playback transport bar and the range tool on the date-point
track, driven by the task 3 chain playback engine and the task 2
`AnimationChainStore`. On the wide layout in Date mode, the reader sees a
transport bar at the bottom-left of the map with Play / Pause / Replay, step
back / step forward, a Range toggle, 1× 2× 4× and a readout. With Range on,
dragging across the date points sets a range shown as a band with IN and OUT
handles, which can also be moved with the keyboard.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. The manager asked for task 4 to start on a branch
stacked on the task 3 head `9bc7806`. Work is on branch
`bob-20261226-playback-desktop-range`. No landing or deploy is authorized by
this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 4 of the breakdown, §1
  (controls and layout), §2 (range and playback rules) and §2b (range handles).
- `../implementation-plan.md`, elapsed-time playback.
- `BOB-20261226-S2QYP1-playback-chain-engine.md`, task 3 engine.
- `BOB-20261225-GEAB0E-playback-animation-points.md`, notes for task 4.

## Scope

- Desktop transport bar: Play / Pause / Replay, step back / step forward
  (shown once playback has started), Range toggle, 1× 2× 4×, readout, and
  clear-range ✕. No By date / By chapter switch.
- Range tool on the date-point track: drag across date points while Range is
  on to set IN and OUT; band with IN and OUT handles; handles move with the
  arrow keys, Home and End; handles cannot pass the last date point at Read
  through, because later date points are not on the track.
- Readout counts animation points in the range, with an estimated duration at
  the chosen speed.
- Playhead line on the track while playback has started.
- "Preparing playback…" in the transport while the chain is built on first
  Play, for devices where the idle build was skipped.
- Idle chain build on the wide layout, through `scheduleAnimationChainBuild`.

## Out of scope

- Phone Play/Pause and the phone status chip (task 5).
- Date-card Play from here / Play to here (task 6).
- Map animation layers: ships, lanes, bursts (task 7).
- Moving the app's As of with the playhead, the info card following playback,
  history and reduced-motion stepping (task 8).
- Landing and deploy.

## Acceptance criteria (from the ADR task 4 row)

1. No chapter-order switch.
2. Handles snap as decided in §2b and cannot pass Read through.
3. Keyboard operable.
4. Readouts count only animation points in range.
5. Component tests and desktop e2e.

## Decisions

- The transport and range tool appear only on the wide layout (at least
  1200 px) in Date mode. Compact layouts get the phone controls in task 5.
- Dragging sets a range only while the Range toggle is on, so normal track
  scrolling and date-point clicks keep working.
- Task 4 draws the playhead on the track but does not move the app's As of.
  As of following the playhead belongs to task 8.
- Changing Read through, the timeline mode or As of by hand stops playback.
  A new Read through also clears the range.
- Setting a range builds the chain on demand if it is not built yet, so the
  readout can count animation points.
- The transport is limited in width and wraps, so its clear button is not
  covered by the astronomy notice at the bottom-right of the map.

## Manual browser test checklist (for Maciej)

Use a desktop window at least 1200 px wide.

1. Set Read through to a chapter in book 2 or later and switch to Date mode.
   The transport bar appears at the bottom-left of the map with Play, Range,
   1× 2× 4× and the hint "Drag across the dates to set a range". There is no
   By date / By chapter switch.
2. Switch to Chapter mode. The transport bar disappears. Switch back.
3. Press Play. Playback starts from the current As of; the button becomes
   Pause, step buttons appear, the readout shows "Playing · <date>" and a
   cyan playhead line moves along the track. The map itself does not animate
   yet (task 7), and As of does not move yet (task 8).
4. Press Pause. The playhead stops and the readout says "Paused at <date>".
   Step forward and step back move one animation point. Press Play to resume.
5. Choose 2× and 4× during playback. Playback speeds up.
6. Press Range, then drag across a few date points on the track. A gold band
   with IN and OUT handles appears, and the readout shows the range and
   "<n> animation points · about <s> s at <speed>".
7. Focus the IN handle with Tab and press the arrow keys, Home and End. It
   moves one date point at a time and never past the last date point. Do the
   same with OUT.
8. Press Play range. Playback runs from IN to OUT and ends with
   "Paused at out · <OUT date>"; the button reads "Replay range".
9. Press ✕. The range disappears and the hint returns.
10. While playing, change As of or Read through. Playback stops.
11. Narrow the window below 1200 px. The desktop transport is not shown.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/playback-desktop.spec.ts`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Started from task 3 head `9bc7806`. Added the transport bar,
  range tool, playhead, component tests and desktop Chromium e2e.

## Review fixes (2026-12-26)

The review of `2ff38dc` approved task 4. Five P3s are fixed:

- **Pending Play timeout.** The first-Play build timer is kept in a ref and
  cleared on unmount, so it cannot start playback after the view is gone.
- **Handles and the pointer.** Range handles have `pointer-events: none`
  unless the Range tool is on, so with Range off they no longer sit over the
  date points.
- **Overlay outside the list.** The range overlay is no longer an extra
  `<li>` in the date-point list. It sits beside the list in a
  `.date-point-track-shell` wrapper that spans the full track width.
  The `aria-hidden={undefined}` attribute is gone.
- **Readout announcements.** The primary readout line ("Preparing
  playback…", "Playing · <date>", "Paused at <date>") is a polite live
  region. The secondary line with the "n of m" counts and the range summary
  is outside it, so per-frame updates are not announced.
- **Step e2e.** The playhead exposes its chain position as
  `data-position`. The step test now asserts that step forward moves
  it to the next animation point, and `void before` is removed.
