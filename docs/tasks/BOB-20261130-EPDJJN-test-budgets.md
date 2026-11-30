# BOB-20261130-EPDJJN: Test robustness as the corpus grows

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-11-30

## Objective and user-visible outcome

Keep the existing e2e and unit-test assertions as Book 3 grows, by capping
local three-browser Playwright workers and giving the heavy multi-step
specs (and the star-guard unit test) explicit budgets with headroom. No
reader-visible behaviour change is intended. A modest Chromium
time-to-interactive increase from the 3.51–3.60 chapter batch is reported
in the diagnosis, but this task does not attempt an application speed-up.

## Authorization

The Captain (Maciej), relayed by the Piotr Developer Manager on
30 November 2026 (Europe/Warsaw), authorised this test-robustness work on
review branch `bob-20261130-test-budgets` from master `1615e26`. Push the
branch for review; do not land it. After it lands, retry
`land/book3-3.51-3.60`. No LAN or production deploy. `~/extraction-scratch`
stays read-only; no book text leaves the machine.

## Binding references

- `playwright.config.ts`
- `scripts/land_and_verify.py` (`write_e2e_configs`)
- `tests/e2e/atlas.spec.ts` (including the 533 `test.setTimeout` precedent)
- `tests/e2e/chapter-titles.spec.ts`
- `tests/e2e/chapter-stepper.spec.ts`
- `tests/unit/unmapped-catalogued-star-guard.test.ts`
- `tests/unit/narrative-activity-order.test.ts`
- `../development-process.md`

## In scope

- Diagnose why WebKit `atlas.spec.ts:1485` and `:3050` take longer than
  Chromium/Firefox in isolation, and whether app initial load grows with
  chapter count.
- Cap local Playwright workers when all three browsers run; leave CI
  (`--workers=1` per browser job) unchanged.
- Give heavy atlas specs, and any other isolated e2e that takes over 20s
  on any browser, an explicit per-test budget with headroom. Keep every
  assertion. Do not raise the global Playwright timeout.
- Star-guard: a real cheap speed-up if one exists, otherwise raise its
  20s budget with headroom and justify it.
- Every-chapter (63.7s vs 90s): leave it, or adjust only if justified.
- Fast checks on the branch. One full 3-browser e2e plus CSP on a scratch
  worktree that merges 3.51–3.60 data (data not committed to the branch).
- Push the review branch; do not land it.

## Out of scope

- Landing this branch or the 3.51–3.60 batch.
- Changing assertions, sampling chapters, or weakening star-guard.
- Application performance work (world-generation or startup speed-ups).
- Raising the global Playwright test timeout.
- Changing CI worker settings.
- LAN or production deploy.

## Acceptance criteria

- Local three-browser Playwright is capped at 2 workers, with the reason
  documented; CI still runs one browser per job with `--workers=1`.
- `atlas.spec.ts:1485` and `:3050` (and other isolated >20s cases) have
  explicit `test.setTimeout` budgets with comments that mark the timings
  as local observations, following the 533 precedent. Assertions are
  unchanged.
- Star-guard either has a real cheap speed-up or a justified higher
  budget with headroom.
- Every-chapter either stays at 90s with a note, or is adjusted with a
  justification.
- Fast checks pass on the branch. A scratch 3-browser e2e+CSP run with
  3.51–3.60 data merged (not committed) has fewer official-suite timeouts
  than the 24 observed on the batch-6 landing attempt.
- The review branch is pushed; it is not landed.

## Validation

- `python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
  `npm run typecheck`, `npm run narrative:manifest`, `npm test`,
  `npm run data:test`, `npm run data:validate`, `npm run narrative:validate`,
  `npm run build`, `git diff --check`.
- One 3-browser e2e plus CSP on ports 4211/4210 in a scratch worktree
  that has this branch plus `5dd09423` data, compared with the 24
  timeouts from `~/land-verify/book3-3.51-3.60-checks`.

## Documentation and generated artifacts

- This task file is the working record. Diagnosis numbers and the
  scratch e2e comparison belong here or in the review report. No ADR.

## Known risks

- WebKit isolated duration for `:3050` varied (31–54s). A 120s budget
  follows the 533 precedent; a later fold-in may still be needed if
  variance grows.
- Capping workers to 2 lengthens wall-clock for a full local 3-browser
  run but should reduce load-induced timeouts.
- App startup itself slowed by ~1.1s on Chromium for the ten added
  chapters. That is reported, not fixed here; later batches will add
  more.

## Diagnosis (local observations, piotr, 2026-11-30, Europe/Warsaw)

Master `1615e26` has 188 chapters (Book 3 through 3.50). The land
worktree `5dd09423` has 198 chapters (Book 3 through 3.60). Isolated
timings used `--workers=1` on ports 4211, with a 120s diagnostic budget
so over-budget cases could finish.

### Isolated `atlas.spec.ts:1485` and `:3050`

1485 does two `page.goto("/")` loads (one per viewport). 3050 does a
`goto` plus a `reload`.

| Spec | Browser | Master 1615e26 | Land 5dd09423 |
| --- | --- | --- | --- |
| 1485 | Chromium | 18.5s | 20.6s |
| 1485 | Firefox | 20.9s | 23.1s |
| 1485 | WebKit | 25.8s | 29.6s (earlier isolated batch-6 reruns: 31.0s ×3, all timed out at 30s) |
| 3050 390x844 | Chromium | 20.9s | 23.9s |
| 3050 1280x800 | Chromium | 19.9s | 22.1s |
| 3050 390x844 | Firefox | 21.2s | 23.3s |
| 3050 1280x800 | Firefox | 21.3s | 23.8s |
| 3050 390x844 | WebKit | 27.0s | 54.0s (earlier isolated batch-6 reruns: 31.4–32.3s, all timed out at 30s) |
| 3050 1280x800 | WebKit | 28.3s | 35.1s (earlier isolated batch-6 reruns: 32.3–32.6s, all timed out at 30s) |

WebKit is ~7–9s slower than Chromium on the same tree. The extra ten
chapters add ~2–4s on Chromium/Firefox and more on WebKit. That is why
WebKit crosses the 30s default budget in isolation after 3.60, while
Chromium/Firefox stay in the mid-20s.

The 54s WebKit 3050 (390x844) reading is variance on the same machine;
the 30s budget is still wrong even at the 31–35s cluster.

### App initial load (Chromium, one measurement each)

Cold load to the map, badge, and inspector becoming visible is almost
entirely `DOMContentLoaded` / module evaluation and world generation,
not network (`responseStart` ~47–50ms; `transferSize` 915 on both
trees).

| Mark | Master 1615e26 | Land 5dd09423 | Delta |
| --- | --- | --- | --- |
| Cold `domContentLoaded` | 8.72s | 9.80s | +1.08s |
| Cold map visible | 8.91s | 10.05s | +1.14s |
| Cold inspector visible | 8.92s | 10.07s | +1.15s |
| Cold map-performance bridge | 9.21s | 10.37s | +1.16s |
| Second `goto` map visible | 8.54s | 9.63s | +1.09s |

This is a user-facing startup regression of about 1.1s (~13%) for ten
added Book 3 chapters. 1485 and 3050 are dominated by those loads (two
navigations each), not by a long chain of extra test steps. The test
fix is a per-spec budget plus a local worker cap; the app slowdown is
reported, not addressed here.

Other isolated batch-6 cases over ~20s: `atlas.spec.ts:445` (~25–26s,
already 45s and still timed out at ~47s under the default worker cap),
`chapter-titles.spec.ts:86` WebKit desktop (~20.4–20.6s), and
`chapter-stepper.spec.ts:67` WebKit (~19.6–20.1s).

## Log

### 2026-11-30

- Allocated this ID with `python3 scripts/tasks.py new-id --date 2026-11-30`.
- Branch `bob-20261130-test-budgets` from master `1615e26`.
- Diagnosis as above; land worktree left in place and not edited.
