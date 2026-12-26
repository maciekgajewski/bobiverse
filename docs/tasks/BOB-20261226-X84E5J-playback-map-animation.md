# BOB-20261226-X84E5J: map animation layers (ADR-0045 task 7)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

During playback, the map shows the story moving: ships of every character
glide along their travel legs from departure to arrival, the 33 travel
corridors draw in as lanes when they open, arrivals pulse, battles and
destructive events burst at their star system, and the star destruction at
the end of Book 3 explodes. Nothing past Read through is drawn.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. Work is on branch
`bob-20261226-playback-map-animation`, stacked on the task 6 head
`5fe39ff`. No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 7 of the breakdown, §2
  rules 9, 10, 12 and 15, §2a, §4, §5 and §7.
- `../technical-design.md`, elapsed-time playback.
- `BOB-20261226-S2QYP1-playback-chain-engine.md`, glide progress and the
  note that task 7 makes `view()` reuse one object if it calls it per frame.

## Scope

- Ships for every character's legs, gliding along the ADR-0037 path with the
  task 3 chain progress, across intermediate animation points.
- Lane openings for all 33 corridors, drawn in during the transition that
  reaches the opening.
- Arrival pulses, battle and destruction bursts, and the star-destruction
  finale.
- Spoiler ceiling: the layers use the chain and legs cut at Read through.
- Two task 6 follow-ups: the date-card status line reads
  "Finished · <IN> → <OUT>" after playback ends, and on the phone the
  date-card sheet closes only when the action started or queued playback.

## Out of scope

- Reduced-motion still frames, the info card following playback, history and
  As of following the playhead (task 8).
- Event chips and the "Now" list from the design note.
- Spoiler audit and performance measurement (task 9).
- Landing and deploy.

## Acceptance criteria (from the ADR task 7 row)

1. Ships glide smoothly from departure to arrival across intermediate points.
2. Lanes draw in at their opening point.
3. Tagged events burst or explode at their star system.
4. Nothing whose arrival or event is past Read through renders.

## Decisions

- The layers show only while playback is playing, paused or ended. When idle,
  the map is unchanged.
- Point effects and lane drawing play during the transition that reaches
  their point (ADR §2a). A point that is the first in the chain is settled
  from the start.
- An arrived ship stays parked at its destination until playback stops. A
  fallback arrival without a departure shows the ship at its destination
  from the arrival on.
- The camera is not moved.
- The layers read the engine in `useFrame` through a ref, so they add no
  React state update per frame. `view()` now reuses one object.
- Leg paths and the star-system mapping are derived once per Read through,
  with the same Read-through cut as the chain.
- Reduced motion is left to task 8, which owns the still frames.

## Manual browser test checklist (for Maciej)

Desktop, window at least 1200 px wide:

1. Set Read through to the end of book 4, switch to Date mode and press Play.
   Nothing on the map moves before Play. The camera does not move.
2. Watch the ships: small cyan ships glide along travel legs, including legs
   of characters other than Bobs, and keep moving across several steps. After
   arrival a ship stays at its destination.
3. Lanes (teal) draw in when playback reaches the point where the corridor
   opens, and stay drawn afterwards.
4. Battles and destructive events show an orange burst at their star. The
   star destruction at the end of Book 3 shows a larger pale violet
   explosion and leaves a hollow remnant ring.
5. Pause: ships, lanes and bursts freeze. Resume: they continue.
6. Let playback finish. The layers stay in their final state. Open a date
   card: its status line reads "Finished · <IN> → <OUT>".
7. Change As of or Read through. Playback stops and the layers disappear.
8. Lower Read through to book 1 and play. No ship, lane or burst from later
   books appears.

Phone, or phone emulation at 390x844:

9. In Date mode, tap the Play pill. Ships, lanes and bursts appear on the map
   at 1×.
10. Open a date card and tap Play from here. The sheet closes and playback
    starts.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/playback-map.spec.ts`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from task 6 head `5fe39ff`. Added the map
  animation layers and the two task 6 follow-ups.
- 2026-12-26: Checks: typecheck, lint (only the 2 pre-existing fast-refresh
  warnings), Prettier, tasks check and diff check pass. `npm test`: 1367 of
  1370 passed; the 3 failures (two 5000 ms timeouts and one About focus check
  in App.test) passed when those files were rerun alone (108 of 108). Chromium
  playback e2e on port 5197: 18 of 18 passed, including the 2 map-layer tests.
  On desktop the chain was still not built 8 s after load, so the layers mount
  on the first Play; the idle map is unchanged either way.
- 2026-12-26: Follow-up on the desktop idle build: `requestIdleCallback` was
  called without a timeout and starved under R3F's continuous WebGL
  `requestAnimationFrame` loop in software WebGL. Added
  `IDLE_BUILD_TIMEOUT_MS = 2000` to `scheduleAnimationChainBuild`, plus a
  unit assertion and a desktop e2e check that the chain reaches `idle`
  without Play. Unit/component (4 files, 67 tests), targeted Chromium e2e on
  port 5198 (6 of 6), typecheck, lint, Prettier, tasks check and diff check
  all pass.
- 2026-12-26: Review fixes for `4508410`:
  - P2-1: added `IDLE_BUILD_TIMEOUT_MS = 2000` to `requestIdleCallback` in
    `scheduleAnimationChainBuild` so R3F's continuous WebGL `rAF` loop cannot
    starve the desktop idle build; added a unit check and desktop e2e check
    that the chain reaches `idle` without Play.
  - P2-2: `usePlaybackController` now commits `snapshot` state only on
    discrete changes (`status`, `speed`, `index`, `startIndex`, `endIndex`,
    `datePoint`) and notifies ref-driven subscribers (`PlaybackRangeOverlay`
    playhead, `PhonePlaybackControls` progress strip) per frame without React
    re-renders; memoized `PlaybackMapLayers` and replaced `new Color(...)`
    with a colour string; added a render-budget test.
  - P2-3: subdivided lane polylines to at least 32 segments
    (`LANE_MIN_SEGMENTS`) with `laneDrawVertexCount` so straight lanes draw
    in smoothly; added a unit test verifying `drawn = 0.5` draws half length.
  - P3: `buildAnimationChain` / `AnimationChainStore` now return `geometry`
    (`legs`, `astronomyByLocation`) alongside the chain, removing the
    duplicate `playbackGeometrySources` world rebuild.
  - Validation: typecheck, lint (0 errors, 2 pre-existing warnings),
    Prettier, tasks check and diff check pass. `npm test`: 1371 of 1372
    passed; the 1 timeout in `App.test` passed when rerun alone (102 of 102).
    Targeted Chromium playback e2e on port 5199: 18 of 18 passed.
