# BOB-20261226-P9ADT7: spoiler audit, performance and full e2e (ADR-0045 task 9)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Playback shows nothing past Read through or, during playback, past the
playhead, on desktop and phone, including continuous discovery, event labels,
the label-icon legend and the phone scrubber. The animation chain builds in a
module Worker so first Play on phones and desktop idle builds do not stall the
main thread. History tests no longer wait a fixed 20 ms.

## Authorization

The manager and Maciej approved starting ADR-0045 task 9, relayed by the
Piotr Developer Manager on 26 December 2026. Branch
bob-20261226-playback-audit from origin/master 3f5013e.
No landing or deploy is authorized by this task.

## Binding references

- ../adrs/0045-elapsed-time-playback-mode.md, sections 5 and 7 and task breakdown row 9.
- ../adrs/0019-bob-034-software-renderer-performance-budget.md, software-renderer frame budget.
- ../technical-design.md, elapsed-time playback.
- BOB-20261225-GEAB0E-playback-animation-points.md, Budget and notes for task 9 (Worker on phone jank).
- BOB-20261226-S2QYP1-playback-chain-engine.md, item 9.
- BOB-20261226-4AGXW2-e2e-trim.md, settle() follow-up.
- BOB-20261226-B3H8EW-mobile-playback-layers.md, legend and phone bar.

## Budget source and doc conflict

- **Authoritative budget (ADR-0045 §7, accepted ADR):** median frame interval
  at most 33.4 ms, no raw frame interval above 100 ms, on desktop and phone
  viewports.
- **Conflict:** the "no main-thread task over 50 ms" long-task budget appears
  only in task files (GEAB0E "Budget" and S2QYP1 item 9), not in ADR-0045 §7.
  It is treated as secondary here.
- **Device and throttle choice:** neither ADR-0045 §7 nor ADR-0019 specifies a
  CPU throttle rate (ADR-0019 measures unthrottled SwiftShader on desktop). We
  measure desktop unthrottled and phone at 4× CDP CPU throttling (with 6×
  recorded as an additional stress point).

## Scope

- Corpus-wide ceiling audit across Read through values, including discovery,
  event labels outside playback, the legend and the phone scrubber lock.
- Playback frame budget and long tasks on desktop (unthrottled) and phone
  (4× CPU throttled), plus moving the chain build to a module Worker.
- Replace the fixed 20 ms settle() waits in the App history tests.
- Full 3-browser e2e and CSP.

## Out of scope

- Rewriting generateNarrativeWorld to be incremental across As-of crossings. A trial that cached the hard-ceiling projection per Read through (microbenchmark 15.1 ms to 2.3 ms per call) gave no frame-interval gain, because the long intervals are dominated by SwiftShader readback (see below), and was reverted.
- New playback features, landing and deploy.

## Acceptance criteria

1. For every Read through, the chain, discovery positions and event labels
   built from the full corpus equal those built from the prefix corpus.
2. During playback only stars revealed by the discovery list are shown; a
   star missing from the list is not taken from the As-of set.
3. Outside playback, an event label shows only at a star known on the map.
4. The legend and the phone scrubber show nothing past Read through.
5. Chain build runs off the main thread in a module Worker (allowed by CSP
   worker-src 'self' / script-src 'self'), eliminating the phone first-Play
   freeze; before/after frame and long-task metrics recorded.
6. No fixed-time waits remain in the App history tests, and no timeout is
   raised.
7. Full 3-browser e2e and CSP pass.

## Performance measurements (production preview, Read through 4.67, headless Chromium)

Chain build (Vitest, median of 7 runs after warm-up, AMD Ryzen 5 5600):
- Read through 4.67: 428.7 ms (min 406.1, max 441.1; 185 points, 19 discovery entries, 15 labels).
- Read through 2.20: 70.3 ms (min 67.1, max 75.2; 79 points, 13 discovery entries, 8 labels).

Idle map (no playback, 8 s window):
- Desktop (1440×900, unthrottled): median 16.7 ms, max 33.4 ms, 0 intervals > 100 ms, 0 long tasks.
- Phone (390×844, 4× CPU): median 16.7 ms, max 33.4 ms, 0 intervals > 100 ms, 0 long tasks.

Playback before vs after (Worker chain build, WeakMap-cached deriveDatePoints, hoisted Intl.DateTimeFormat, memoized selectedDatePoint, zero-allocation discovery frame check):

| Scenario | Before median / max (ms) | After median / max (ms) | Before >100 ms | After >100 ms | Before max play long task | After max play long task |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop 1440×900, 4× speed, unthrottled | 33.3 / 200.0 | 33.3 / 166.7 | 29 | 22 | 198 ms | 141 ms |
| Desktop 1440×900, 4× speed, 4× CPU stress | 83.3 / 349.9 | 66.7 / 333.4 | 48 | 49 | 243 ms | 217 ms |
| Phone 390×844, 1× speed, 4× CPU | 33.3 / 1949.8 | 33.2 / 233.3 | 18 | 15 | 1858 ms (first Play) | 130 ms |
| Phone 390×844, 1× speed, 6× CPU stress | 33.4 / 2816.5 | 33.3 / 300.0 | 20 | 20 | 2716 ms (first Play) | 224 ms |

Remaining budget misses and root cause:
- Median frame interval meets the <= 33.4 ms budget on desktop (unthrottled: 33.3 ms) and phone (4x CPU: 33.2 ms; 6x CPU: 33.3 ms).
- The ADR-0045 section 7 check "no raw frame interval above 100 ms" misses in headless Chromium with SwiftShader during playback, on discrete As-of date-point crossings. The secondary 50 ms long-task target misses as well.

Interval attribution (CDP trace, desktop 1440x900, 4x speed, unthrottled, 10 intervals above 100 ms):
- Average interval about 117 ms. Main thread busy about 101 ms: JS about 34.5 ms, layout/paint about 8 ms, Commit about 78 ms.
- About 77.8 ms of the Commit is GLES2::ReadPixels and the command-buffer waits under it; the GPU process spends about 79.5 ms per interval in software WebGL. One 178 ms interval was mostly the main thread idle (164 ms) while the GPU process was busy (167 ms).
- No application code reads pixels back: rg finds no readPixels, toDataURL, preserveDrawingBuffer or getImageData in src/. The Canvas sets no preserveDrawingBuffer. The perf and trace scripts do not read pixels either. The ReadPixels comes from headless software compositing of the WebGL canvas (SwiftShader), so it is a measurement artefact of the headless run rather than app work. One e2e spec (playback-effects-camera) takes canvas screenshots, but only in its own test, not during measurement.

Trial of a generateNarrativeWorld change, reverted:
- A change cached the hard-ceiling entity projection per Read through so each As-of crossing no longer replayed all chapters (171 changed lines in src/narrative/model.ts).
- Microbenchmark (Node, Read through 4.67): generateNarrativeWorld about 15.1 ms to about 2.3 ms per call.
- Frame intervals did not improve meaningfully: desktop unthrottled max 166.7 to 150 ms, >100 ms count 22 to 17; phone 4x CPU max 233.3 to 233.4 ms, count 15 to 15. It also skipped orbital-order normalisation for chapters without location writes and changed entity property order, so it was reverted (git revert) and model.ts matches its pre-trial state.

Real-GPU confirmation falls to Maciej's hardware acceptance (checklist item below).

## Manual browser test checklist (for Maciej)

### Desktop (window at least 1200 px wide, Date mode, Read through at the end of book 4)

1. Press Play at 4×. Star names appear one by one as playback advances, never before playback reaches the star. Pause and step back: later stars disappear again.
2. Stop playback. Move As of to a date point with a major event: its label shows at that star. Move away: it disappears.
3. Switch to Chapter mode and select a chapter that dates a major event: the label shows only on that chapter.
4. Open Layers and turn on Label-icon legend. It lists only icon kinds on the current labels and updates when As of or Read through changes.
5. Playback should feel responsive without a noticeable startup freeze.
6. On the real GPU, play at 4x on desktop and on the phone and watch for visible hitches when As of crosses a date point.

### Phone (about 390×844, Date mode)

1. The bottom bar slider ends at the lock, and nothing past Read through can be selected.
2. Tap Play. The "Preparing playback…" state appears briefly while the Worker builds the chain without freezing the page, then playback starts and stars appear one by one.
3. Drag the slider during playback and release: the playhead moves to that date and stays at or before Read through.
4. Turn on Label-icon legend: it lists only icon kinds on the current labels.

## Validation

- npm run typecheck, npm run lint, npm run format:check
- npm test, npm run test:animation-prefix-full
- python3 scripts/tasks.py check, git diff --check
- Full 3-browser e2e and CSP

## Log

- 2026-12-26: Branched from origin/master 3f5013e. Applied ceiling audit fixes (discovery fallback, outside-label knownSystemIds filter, prefix-stability coverage of discovery and eventLabels), replaced the 29 settle() waits in App.test.tsx, added legend-ceiling and scrubber-clamp unit tests, moved chain building to a module Worker, cached deriveDatePoints and hoisted Intl.DateTimeFormat.
- 2026-12-26: Full 3-browser Playwright e2e passed on port 4293 (438 passed, 96 skipped, 0 failed, 0 flaky across Chromium, Firefox, WebKit). CSP e2e extended to click Play/Pause in Date mode and verify the animation-chain module Worker loads from 'self' with 0 CSP violations (3/3 passed across Chromium, Firefox, WebKit). Unit suite 113/113 files (1,414/1,414 tests), full 281-chapter prefix check 2/2 passed.
- 2026-12-26: Tried caching the hard-ceiling projection in generateNarrativeWorld (658923b), then reverted it (e5462b5) because the >100 ms intervals are dominated by SwiftShader ReadPixels readback (about 78 ms of about 117 ms) and the change gave no frame gain. Recorded the attribution and added a hardware-acceptance checklist item.
- 2026-12-26: Checks on the reverted head: format, typecheck and git diff --check pass; lint has only the 2 known warnings. Unit tests first run 1413/1414 (known chronicle <10 ms timing check, 13.99 ms, while duplicate runs loaded the machine), rerun at low load 113/113 files, 1414/1414 tests. Full prefix check 2/2. CSP e2e 3/3. Chromium playback specs on port 4293: 26 passed, 1 skipped. The full 3-browser e2e (438 passed, 96 skipped) ran on code equivalent to this reverted state (src/ identical to 1224deb), so it was not rerun.

Review follow-up (a054101 review):
- Stale Worker result: the pending first-Play flag is replaced by a monotonic request id. resetPlayback and the unmount cleanup bump the counter, and both onChainReady callbacks return early when their request id is no longer current. tests/component/PlaybackStaleWorkerResult.test.tsx drives a fake Worker and delivers results in order: Play at 4.67, Read through drops to 2.20, Play again, the 4.67 result arrives first. The test fails on the old flag and passes with the request id.
- Discovery coverage: the full prefix run now also asserts, for every chapter, that every mapped star known at Read through is listed in the chain discovery (backs the App.tsx playback discovery fallback).
- Perf try, startTransition around the followAsOf projection update (production preview, same scenarios as above): desktop unthrottled median 33.3, max 116.7, >100 ms 6, max play long task 116 ms; desktop 4x CPU median 50, max 200, >100 ms 52, max long task 108 ms; phone 4x CPU median 33.3, max 250, >100 ms 13, max long task 131 ms; phone 6x CPU median 33.3, max 333.4, >100 ms 18, max long task 198 ms. The phone 4x CPU max long task did not drop (130 ms before, 131 ms with startTransition), so the change was discarded without committing.
- The ADR-0045 section 7 gate "no raw frame interval above 100 ms" is unverified in headless Chromium, where SwiftShader ReadPixels readback dominates the long intervals. It is confirmed through Maciej's hardware acceptance (checklist item 6). ADR-0045 section 7 stays authoritative over the secondary 50 ms long-task budget; the ADR is unchanged.
- Checks after the review follow-up: format, typecheck, tasks check and git diff --check pass; lint has only the 2 known warnings. Unit tests 114/114 files, 1415/1415 tests. Full prefix check 3/3 (including the new discovery coverage test). CSP e2e 3/3. Chromium playback specs on port 4293: 26 passed, 1 skipped.
