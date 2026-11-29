# BOB-20261129-PWH6HP: Raise atlas canvas-pick e2e timeout

Status: In progress
Phase: 2 (narrative and astronomy integration)
Last updated: 2026-11-29

## Objective and user-visible outcome

Stop `tests/e2e/atlas.spec.ts` "canvas picking still selects a star just
outside its visible glyph" from timing out at 45s when the three-browser
e2e suite runs Chromium, Firefox and WebKit in parallel. No reader-visible
change. Assertions and chapter data stay unchanged.

## Authorization

The Captain (Maciej), relayed by the Piotr Developer Manager on 29 November
2026 (Europe/Warsaw), authorised diagnosing the Chromium failure on master
`017d6b6` and implementing a minimal fix on a review branch, not landing
it. No LAN or production deploy.

## Binding references

- `tests/e2e/atlas.spec.ts` (the failing canvas-pick test)
- `../../docs/development-process.md` (local stall check / no-PR landings
  are out of scope here)

## Scope

1. On branch `bob-20261129-atlas-pick-test` from master `017d6b6`, raise
   only this test's `test.setTimeout` so a ~30s isolated Chromium run still
   finishes under three-project load.
2. Do not change click positions, assertions, UI code, or chapter or
   candidate data.
3. Run fast checks, this spec in all three browsers with
   `--repeat-each=3`, then the full three-browser e2e plus CSP.

## Out of scope

- Landing, pushing master, a LAN or prod deploy.
- Changing `land_and_verify.py` or global Playwright worker counts.
- Chapter, candidate, or astronomy data.

## Acceptance criteria

- The named test keeps its assertions and still pins chapter 1.61 and
  WISE 0855-0714.
- Fast checks pass.
- That spec passes in Chromium, Firefox and WebKit with
  `--repeat-each=3`.
- The full three-browser e2e and CSP suite is run on this branch and the
  results are reported.
- `python3 scripts/tasks.py check` passes.

## Evidence of completion

Review branch `bob-20261129-atlas-pick-test`. Fast-check and e2e logs to
be recorded after the runs.
