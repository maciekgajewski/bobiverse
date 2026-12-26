# BOB-20261226-DF6N2D: audit and split atlas.spec e2e

Status: In progress
Phase: engineering (test suite)
Last updated: 2026-12-26

## Objective and user-visible outcome

Review `tests/e2e/atlas.spec.ts` against the project test rule (test
behaviour, not React, CSS or constants; non-browser-specific logic runs in
Chromium only; Firefox and WebKit run @smoke and browser-specific tests).
Remove tests that only re-check browser, three.js or constant behaviour or
duplicate coverage elsewhere, re-time the serial Chromium atlas.spec run, and
split the file only if it still runs over 12 minutes. No user-visible change.

## Authorization

Assigned as BTD-93 by the Piotr Developer Manager on 26 December 2026. Branch
`bob-20261226-atlas-spec-audit` from master `f26455e`. No landing or deploy
is authorized by this task.

## Binding references

- `../engineering-principles.md`, principle 6 (test behaviour, not
  implementation).
- `../../AGENTS.md`.

## Scope

- Audit of `tests/e2e/atlas.spec.ts`.
- Deletion of tests that fail the rule, with a reason for each.
- Removal of constant/CSS assertions inside tests that otherwise check
  behaviour.
- Timing of the serial Chromium atlas.spec run before and after.
- Split only if the after run is over 12 minutes.

## Out of scope

- Other spec files, landing, deploy.

## Acceptance criteria

1. Each deleted test is listed with a one-line reason.
2. Spoiler guards and behaviour coverage stay.
3. Serial Chromium atlas.spec timing is reported before and after, and the
   split decision follows the 12-minute threshold.
4. Lint, unit tests and the affected e2e pass.

## Audit

### Deleted

- None.

### Trimmed assertions (tests kept)

- "the permanent local backdrop preserves responsive map interaction": removed
  ten `data-*` constant checks (starfield, sprite, render calls, emphasis,
  halo and footprint scales, marker names, grid). Kept the credits placement,
  the same-origin / no cross-origin request check and selection through
  Search.
- "reader progress is confirmed before chapter data is unlocked": removed the
  confirmation-layer `z-index` and chapter-track `display: flex` CSS
  assertions. Kept the confirmation, focus, locking and spoiler behaviour.
- "browser species rows use assigned icons while ordinary rows retain shared
  bullets": replaced the two exact bullet colour checks with presence checks
  of the species icon; the colours are covered by
  `tests/component/ObjectBrowserIcons.test.tsx`.

### Kept on purpose

- "an idle map has no per-frame material or shader-program churn": kept,
  restored byte-for-byte from `f26455e` after review of `bc4afac`. It is a
  performance guard on our own code: it catches the app creating materials or
  shaders every frame on an idle map, and it caught a real regression in task B
  on 26 December 2026 (OutsideEventLayers left 6 two-pass rings mounted). Under
  the test rule it stays.

- "timeline uses global decorative scrollbars and compact chapter spacing
  @smoke": browser-specific scrollbar styling, tagged @smoke, so it runs in
  Firefox and WebKit; the earlier e2e trim kept it for that reason.
- "character routes expose animated direction and reduced-motion chevrons":
  reads a debug presentation counter, but it is the only check that reduced
  motion swaps the animated route pulse for static direction chevrons.
- The three system-mode tests skipped while `ENABLE_ENTER_SYSTEM` is false:
  they cost no runtime and cover a disabled feature.
- Spoiler guards (About caption and GUPPI header illustration before GUPPI is
  known) stay.
- Layout tests that check overlap, truncation, tap-target size and focus are
  reader-visible behaviour and stay.

## Timing

Serial Chromium atlas.spec, workers 1, fullyParallel false, ports 4291/4292.

- Before (master `f26455e`): 8.6 min (wall 516 s), 63 passed, 3 skipped.
- After (`0fe3abd`, with the churn test deleted): 8.4 min (wall 502 s), 62 passed, 3 skipped.
- The churn test was restored after review, so the final file has the same
  test count as before apart from the three trims.

Both are under 12 minutes, so the file is not split.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- Chromium e2e: `tests/e2e/atlas.spec.ts` (after the deploy pause ends)
- `python3 scripts/tasks.py check`

## Results

- Typecheck, lint (two existing warnings in unrelated files), unit tests
  (1415 passed) and `scripts/tasks.py check` passed.
- Chromium atlas.spec after the change: 62 passed, 3 skipped.

## Log

- 2026-12-26: Branched from `f26455e`. Audited atlas.spec; deleted one test
  and trimmed constant/CSS assertions in three kept tests.
- 2026-12-26: Timed before and after; no split needed. Checks passed.
- 2026-12-26: Review of `bc4afac` asked to restore the idle-map churn test; restored exactly from `f26455e`, trims kept.
