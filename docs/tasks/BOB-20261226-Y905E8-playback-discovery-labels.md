# BOB-20261226-Y905E8: Continuous discovery and event labels (ADR-0045 amendment, task B)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

During playback, star systems and their names appear as each system is
discovered, instead of jumping by date point, and never before the playhead or
past Read through. Major events show a map label that appears with the burst
and fades over the next 2 transitions. The same label and settled effect also
show outside playback when that chapter or date is active.

## Authorization

Maciej's feedback on the LAN playback build (26 December 2026, 10:35) was
relayed by the Piotr Developer Manager as his decisions. The manager approved
the plan, with its recommendations, on 26 December 2026. This task covers part
B only. No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, seventh revision (amendment of
  26 December 2026), §2a, §5, §6 and §7, and task breakdown row B.
- `../visual-testing.md`, landing split and the Chromium-only rule for logic
  checks.
- Task A, `BOB-20261226-DW1CD8-playback-3d-effects.md`.

## Scope

- Compute each star system's discovery position on the chain, and the event
  labels, once per Read through with the lazy chain build.
- During playback, the known stars on the map follow the discovery positions
  at the playhead. React state changes only when the revealed set changes.
- Event labels as DOM overlays whose opacity is set through refs, with no
  React state per frame.
- Outside playback, show an event's label and settled effect when As of is on
  the event's date point, or in chapter mode when the viewed chapter dates it.
- With reduced motion, an event label shows only on the still frame of the
  event's own animation point.

## Out of scope

- 3D effects (task A).
- Mobile playback access, deferred until the UI Designer's proposal is approved
  by Maciej.
- Landing and deploy.

## Acceptance criteria

1. During playback, stars and their names appear as each is discovered, never
   before its discovery date, the playhead or Read through.
2. A major event label appears with the burst, fades over the next 2
   transitions, and shows outside playback on its date or chapter.
3. With reduced motion, the label shows only on the event's own still frame.
4. No React state update per frame for discovery or labels.

## Manual browser test checklist (for Maciej)

Desktop, window at least 1200 px wide:

1. Set Read through to the end of book 4 and switch to Date mode.
2. Press Play at 4×. Star names appear one by one as playback goes on, not in
   jumps at each date point, and no name appears before playback reaches the
   star.
3. Pause and step back: stars discovered later disappear again. Step forward:
   they reappear.
4. When a burst appears at a star, a label with the event name appears with it,
   stays for a while and then fades out.
5. Stop playback. Move As of to a date point that has a major event: the
   event's label and its settled effect show at that star. Move As of away:
   both disappear.
6. Switch to chapter mode and select a chapter that dates a major event: the
   label and settled effect show. Select another chapter: they disappear.
7. Turn on reduced motion in the browser or system, and play again. An event
   label shows only while playback is on that event's own point.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- `npm test`
- Chromium e2e: the playback specs, including the new discovery and label tests
- `python3 scripts/tasks.py check`
- `git diff --check`

## Log

- 2026-12-26: Created the branch from task A head `8c58502`.
- 2026-12-26: After the landing churn failure, mounted only the event effects and labels shown at the current As of or chapter, and only playback labels inside their show and fade window. Hidden label text is no longer in the DOM. The outside-label smoke test now expects no label nodes while none are shown. Checks: typecheck, lint, format, tasks check and unit 1402 passed; atlas churn test passed; Chromium playback specs 25 passed and 1 skipped; discovery and label spec passed 3 times solo.
