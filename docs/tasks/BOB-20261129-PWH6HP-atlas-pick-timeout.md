# BOB-20261129-PWH6HP: Raise atlas canvas-pick e2e timeout

Status: Done
Phase: 2 (narrative and astronomy integration)
Last updated: 2026-11-30

## Objective and user-visible outcome

Stop `tests/e2e/atlas.spec.ts` "canvas picking still selects a star just
outside its visible glyph" from timing out at 45s when the three-browser
e2e suite runs Chromium, Firefox and WebKit in parallel. No reader-visible
change. Assertions and chapter data stay unchanged.

## Authorization

The Captain (Maciej), relayed by the Piotr Developer Manager on 29 November
2026 (Europe/Warsaw), authorised diagnosing the Chromium failure on master
`017d6b6` and implementing a minimal fix on a review branch. Landing of
this review branch was approved on 30 November 2026 after fold-in of this
evidence. No LAN or production deploy.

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

- A LAN or prod deploy.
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

Review branch `bob-20261129-atlas-pick-test`, head `a213b13` (timeout
45s → 120s) plus this fold-in. Logs:
`/home/grok-developer/land-verify/atlas-pick-bisect/`,
`/home/grok-developer/land-verify/atlas-pick-fix/`, and
`/home/grok-developer/land-verify/e2e-c2e79bd/`.

Bisect of official Chromium `--repeat-each=3` (default workers, three
tests on three workers):

- `9f64ccf` (pre-Book 3 master): 0/3, all `Test timeout of 45000ms exceeded`
- `6b1a936` (books.json only): 1/3 passed, 2/3 timed out at 45s
- `017d6b6` (landed master): 0/3, all timed out at 45s

Same official test with `--workers=1`:

- `9f64ccf`: 3/3 passed in 28751 / 29511 / 28791 ms (about 29–30 s)
- `017d6b6`: 3/3 passed in 30257 / 28962 / 28763 ms (about 29–30 s)

Reviewed-head (`a213b13`) three-browser results after raising the
timeout:

- Fast checks all rc=0.
- Targeted `atlas.spec.ts:533` in three browsers `--repeat-each=3`:
  Chromium 3/3 (about 1.3 m each); Firefox 2/3 (one `cannot open
  display: :99` xvfb flake); WebKit 2/3 (one 4s `Map camera did not
  settle` flake, recovered 3/3 alone in 23.2 / 23.0 / 22.8 s).
- Full three-browser e2e: Chromium 95 passed + 4 skipped, this test
  passed in 73048 ms (73 s); Firefox 95 passed + 4 skipped, this test
  passed in 38702 ms; WebKit 95 passed + 3 skipped + 1 failed (the
  settle flake at 23267 ms, not the original click hang). CSP 3/3.

On `c2e79bd` (Book 3 chapters 3.11–3.20, still under the old 45s
budget) an isolated WebKit run of this test with `--workers=1
--repeat-each=3` was 2/3: passed in 25.8 s and 29.6 s, then timed out
at 47.1 s (`Test timeout of 45000ms exceeded` on `page.mouse.wheel` at
line 560). That is the same tight 45s budget, not a data-coverage
failure.
