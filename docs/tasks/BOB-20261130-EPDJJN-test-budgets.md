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
- Every-chapter: a real speed-up preferred (share computation or check
  world generation only at prefix boundaries that matter), keeping every
  chapter's production vs reference order compared.
- The App Date-mode component test that timed out at the 5s default
  under load: find why it is slow; budget or fix it.
- Fast checks on the branch. One full 3-browser e2e plus CSP on a scratch
  worktree that merges Extractor batch 7 (`f3516df`, through 3.70; data
  not committed to the branch), which is a superset of 3.51–3.60.
- Unit budgets must have headroom through about 3.76, validated against
  the `f3516df` scratch merge.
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
  budget with headroom through about 3.76.
- Every-chapter is sped up without dropping per-chapter order
  comparisons, and its 90s budget has headroom through about 3.76 under
  load.
- The App Date-mode test that expired at 5s under load has a justified
  budget or a fix; assertions are unchanged.
- Fast checks pass on the branch. A scratch 3-browser e2e+CSP run with
  `f3516df` (3.51–3.70) data merged (not committed) has fewer
  official-suite timeouts than the 24 observed on the batch-6 landing
  attempt.
- The review branch is pushed; it is not landed.

## Validation

- `python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
  `npm run typecheck`, `npm run narrative:manifest`, `npm test`,
  `npm run data:test`, `npm run data:validate`, `npm run narrative:validate`,
  `npm run build`, `git diff --check`.
- One 3-browser e2e plus CSP on ports 4211/4210 in a scratch worktree
  that has this branch plus `f3516df` data (Book 3 through 3.70),
  compared with the 24 timeouts from
  `~/land-verify/book3-3.51-3.60-checks`.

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

### 2026-11-30 (batch 7 unit budgets)

The Extractor's batch 7 (`f3516df`, parent `5dd0942`, 208 chapters,
Book 3 through 3.70) timed out three unit tests under a full vitest
load: every-chapter (90s), star-guard (20s on that tree; this branch
already raises it to 45s), and an App Date-mode component test (5s
default). Unit timings below are isolated vitest on a local scratch
merge of this branch with `f3516df` (not committed).

- Star-guard at 3.70: 9.5–10.1s isolated (16.9s in a full `npm test` at
  3.50/3.60). The existing 45s budget has headroom through about 3.76.
  Still no cheaper shared-fixture skip; the case is one real-corpus
  `validateNarrativeCorpus`.
- Every-chapter at 3.70: 58s isolated with one collect+world per
  chapter (and a 90s timeout under Extractor load). After the speed-up:
  one shared collect filtered per prefix (guarded by a mid-prefix fresh
  collect), incremental ready-set reference order (same pick as the
  previous rescan), and `generateNarrativeWorld` only at the first and
  last chapter of each book. Every chapter's production vs reference
  order is still compared. Isolated time: 31.9s. 90s leaves headroom
  under load through about 3.76.
- App Date-mode: the slow case is `clears chapter inspection in Date
  mode while preserving eligible object selections` (1.8s isolated at
  3.70). It renders the full App and switches Chapter/Date mode three
  times, so the work scales with the corpus; there is no accidental
  extra loop to strip. The default 5s budget expired under load. It,
  plus the two other Date-mode cases over 1s (`does not persist active
  Date context...` 1.1s, `generates at most one world for zero-state
  and date-mode transitions` 1.1s), now have a 15s budget with
  headroom through about 3.76. Assertions are unchanged.

The official 3-browser e2e proof is moved to an `f3516df` scratch merge
(a superset of 3.51–3.60). A 5dd0942 e2e started earlier was stopped
so this work could proceed; that run is not the proof.
