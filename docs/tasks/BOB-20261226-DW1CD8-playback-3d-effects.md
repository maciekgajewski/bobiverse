# BOB-20261226-DW1CD8: 3D star effects in playback (ADR-0045 amendment, task A)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

During playback, bursts, arrival pulses and the star-destruction explosion look
the same from every camera angle and stay fixed at their star system. Today the
flat rings are fixed in one plane, so they shrink or disappear when the camera
orbits to look along that plane.

## Authorization

Maciej's feedback on the LAN playback build (26 December 2026, 10:35) was
relayed by the Piotr Developer Manager as his decisions. The manager approved
the plan, with its recommendations, on 26 December 2026. This task covers part
A only. No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, seventh revision (amendment of
  26 December 2026), §4 and the task breakdown row A.
- `../visual-testing.md`, landing split and the Chromium-only rule for logic
  checks.

## Scope

- The ADR-0045 amendment for all of Maciej's feedback: §2a event labels, §4
  camera-facing effects, §5 continuous discovery, §6 reduced motion for labels,
  §7 budget, and task rows A and B before task 9, with mobile deferred.
- Put every playback effect (arrival pulses, battle and destruction bursts, the
  finale and its remnant) inside a camera-facing drei `Billboard`.

## Out of scope

- Continuous discovery and event labels (task B).
- Mobile playback access, deferred until the UI Designer's proposal is approved
  by Maciej.
- Landing and deploy.

## Acceptance criteria

1. Playback effects face the camera, so a burst stays visible with the camera
   orbited about 90° to where the old flat ring was edge-on.
2. One Chromium-only pixel e2e reproduces the bug: it fails on master and
   passes on this branch.
3. Existing effect tests stay green.

## Manual browser test checklist (for Maciej)

Desktop, window at least 1200 px wide:

1. Set Read through to the end of book 4, switch to Date mode and press Play.
2. When a burst appears at a star (an orange burst, or the larger pale violet
   explosion near the end), drag the map to orbit the camera, including about a
   quarter turn and from above or below.
3. The burst stays visible and keeps its round shape from every angle, and it
   stays at its star instead of moving with the camera.
4. Check arrival pulses (small cyan rings) the same way.
5. Pause during a burst and orbit again: the paused effect stays visible.

Phone, or phone emulation at 390x844:

6. Tap the Play pill and drag to orbit during a burst. The effect stays visible.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm test`
- Chromium e2e: the playback specs, including the new camera-angle test
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from origin/master `c2a4769`. Added the
  ADR-0045 amendment and put the playback effects in a camera-facing Billboard.
- 2026-12-26: Added one Chromium-only pixel e2e,
  `tests/e2e/playback-effects-camera.spec.ts`. It pauses on a settled burst,
  orbits the camera horizontally until the camera is about in the plane of the
  old flat rings, and checks that the largest group of burst-ring pixels is
  still round (width divided by height above 0.6). With the master layers the
  test fails (ratio about 0.16 to 0.24, a thin upright ellipse); on this branch
  it passes (ratio about 0.98, a full circle).
- 2026-12-26: Checks: typecheck, lint (0 errors, 2 pre-existing warnings),
  Prettier, tasks check and diff check pass. `npm test`: 1365 of 1365 passed
  (after linking `.venv` into the worktree). Chromium playback e2e on port
  4291: 17 passed, 1 skipped (the landscape run of a portrait-only phone test).
