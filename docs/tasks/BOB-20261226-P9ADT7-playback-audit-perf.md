# BOB-20261226-P9ADT7: spoiler audit, performance and full e2e (ADR-0045 task 9)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Playback shows nothing past Read through or, during playback, past the
playhead, on desktop and phone, including continuous discovery, event labels,
the label-icon legend and the phone scrubber. Playback keeps the frame budget
on desktop and phone viewports. History tests no longer wait a fixed time.

## Authorization

The manager and Maciej approved starting ADR-0045 task 9, relayed by the
Piotr Developer Manager on 26 December 2026. Branch
bob-20261226-playback-audit from origin/master 3f5013e.
No landing or deploy is authorized by this task.

## Binding references

- ../adrs/0045-elapsed-time-playback-mode.md, sections 5 and 7 and task breakdown row 9.
- ../technical-design.md, elapsed-time playback.
- BOB-20261225-GEAB0E-playback-animation-points.md, Budget and notes for task 9.
- BOB-20261226-S2QYP1-playback-chain-engine.md, item 9.
- BOB-20261226-4AGXW2-e2e-trim.md, settle() follow-up.
- BOB-20261226-B3H8EW-mobile-playback-layers.md, legend and phone bar.

## Scope

- Corpus-wide ceiling audit across Read through values, including discovery,
  event labels outside playback, the legend and the phone scrubber lock.
- Playback frame budget and long tasks on desktop and a CPU-throttled phone
  viewport.
- Replace the fixed 20 ms settle() waits in the App history tests.
- Full 3-browser e2e and CSP.

## Out of scope

- New playback features, landing and deploy.

## Acceptance criteria

1. For every Read through, the chain, discovery positions and event labels
   built from the full corpus equal those built from the prefix corpus.
2. During playback only stars revealed by the discovery list are shown; a
   star missing from the list is not taken from the As-of set.
3. Outside playback, an event label shows only at a star known on the map.
4. The legend and the phone scrubber show nothing past Read through.
5. Playback median frame interval at most 33.4 ms and no interval above
   100 ms on desktop and phone viewports; long tasks recorded.
6. No fixed-time waits remain in the App history tests, and no timeout is
   raised.
7. Full 3-browser e2e and CSP pass.

## Validation

- npm run typecheck, npm run lint, npm run format:check
- npm test, npm run test:animation-prefix-full
- python3 scripts/tasks.py check, git diff --check
- Full 3-browser e2e and CSP

## Log

- 2026-12-26: Branched from origin/master 3f5013e.
