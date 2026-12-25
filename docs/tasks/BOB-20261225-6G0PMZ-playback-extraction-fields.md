# BOB-20261225-6G0PMZ: playback extraction fields (ADR-0045 task 1)

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Add the optional extraction fields that elapsed-time playback (ADR-0045) needs:
an event `animation_kind` and an appearance `journey_timing`, with schema,
validation and the extraction contract. No visible change in the app. The
Bobiverse Extractor authors the data in a later task.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. Work is on branch
`bob-20261225-playback-extraction-fields` from `origin/master` (`1e29785`). No
landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 1 of the breakdown, "What is
  missing", "Animation points" and "Journey timing".
- `../chapter-extraction.md`, `../data-model-definition.md`.

## Scope

- Optional `animation_kind` on `event` and `event_update`.
- Optional `journey_timing` on appearances, explicit timing only.
- Schema and semantic validation in `narrative:validate`, with a count report.
- Extraction contract in `../chapter-extraction.md` and field notes in
  `../data-model-definition.md`.
- Python schema tests and TS validation tests on fixtures.

## Out of scope

- Authoring real data in chapter JSON.
- The animation-point generator and the speed-constants table (task 2).
- Any UI change, landing or deploy.

## Acceptance criteria

1. The schema accepts only valid `animation_kind` values and valid
   `journey_timing` objects.
2. Validation rejects a departure after the arrival, an unknown
   `source_chapter`, a precision that does not match its date, and a note with
   quotation marks.
3. `narrative:validate` reports counts of tagged events, explicit timings and
   stated speeds.
4. No chapter data changes and no prose is copied.
5. `npm run validate`, `python3 scripts/tasks.py check` and `git diff --check`
   pass.

## Validation

- `npm run validate`
- `npm run narrative:validate`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Documentation and generated artifacts

- This task file, the schema, `../chapter-extraction.md` and
  `../data-model-definition.md`.

## Known risks or unresolved decisions

- Review of `cf7281f`: `departure` is dropped from `animation_kind`; departure
  points are derived, not tagged.
- `duration_frame` is added because the ADR requires recording which frame a
  stated duration uses.
- The drive generations and their confirmed speeds come from the later
  extraction pass; the 0.75 c placeholder applies until then.

## Note for task 2

- The generator attaches explicit `journey_timing` only when the leg is the same
  in the full corpus as at the arrival's own chapter. If later data reclassifies
  the leg, it drops the explicit timing for that leg, falls back to derived
  timing, and logs a warning.

## Log

- Delta review #2 of `bf93f83` was clean. Three small P3 fixes followed: allow
  the typographic apostrophe ’ in notes, reject durations over 10000 years, and
  add the task-2 warning line to the extraction contract.
- Deliberately skipped: extra month-end slack (at most 3 days) in the duration
  check, and replacing the "9999" soft-ceiling sentinel used by the prefix leg
  check.
- Marked Done for landing, following the earlier date-card links precedent.
