# BOB-20261130-EPDJJN: Test robustness as the corpus grows

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-01

## Objective and user-visible outcome

Keep the existing e2e and unit-test assertions as Book 3 grows, by capping
local three-browser Playwright workers and giving the heavy multi-step
specs (and the star-guard unit test) explicit budgets with headroom. No
reader-visible behaviour change is intended. A modest Chromium
time-to-interactive increase from the 3.51–3.60 chapter batch was first
reported in the diagnosis. Follow-up profiling showed that ~10s Chromium
DCL was Vite-dev / e2e startup, not production. The manager then approved
folding a pure internal startup optimisation into this branch (no
behaviour, schema, or UX change).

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
- Broader application architecture or build-time precomputation (a short
  design would be needed). Pure internal startup/validation/copy-on-write
  optimisations were later folded in with manager approval.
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
- App startup itself appeared to slow by ~1.1s on Chromium for the ten
  added chapters in the original Vite-dev diagnosis. Later profiling
  showed production DCL is already ~1s; the 10–18s figure is the
  Vite-dev projected-location constraint pass. Addressed in this branch.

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

### 2026-12-01 (review B1, nits, and startup optimisation)

Independent review of `bfd60a0` raised blocker B1 and two nits. The
manager approved folding the pure internal startup/perf work into this
branch for a quick re-check.

- B1: the every-chapter test now asserts
  `generateNarrativeWorld(...).activity` against the soft-ceiling cut
  on every chapter again. Four mid-book pairs share a header date
  (`1.12→1.13`, `1.15→1.16`, `1.48→1.49`, `2.72→2.73`), so
  book-boundary worlds alone could miss a changing cut. Production vs
  reference order was already compared per chapter.
- Nit: `chapter-titles.spec.ts` scopes the 45s budget to the desktop
  layout only; the comment matches that observation (WebKit desktop
  ~20.4–20.6s at 3.60). Phone stays on the 30s default.
- Nit: the mid-corpus fresh-collect guard now uses a prefix past Book 1
  (`2.10` when present) and compares full activity records, not just
  keys.

Profiling on `f3516df` (208 chapters, 3.70), piotr, Europe/Warsaw,
distinguished Vite dev from production (vite preview on port 4350;
Vite dev on 4351; never 5173):

| Environment | Zero-state DCL | Canvas / TTI-like | Notes |
| --- | --- | --- | --- |
| Vite dev (before) | 18.4s | 19.2s | `validateSemantics` location-constraint pass 15.9s; 3.57M location clones |
| Production preview (before) | 979ms | 1.75s | Ajv already skipped; constraints already skipped; Zod 97ms; remaining semantics 295ms |
| Returning reader at 3.70, production | 610ms (warm cache) | 2.45s wall | `orderNarrativeActivity` 339ms; `projectRevealedEntities` 144ms of which 108ms was per-chapter location clones; travel histories 361ms |

The ~10s Chromium TTI and the +1.14s for ten chapters were this
dev-only O(D×N×L) constraint pass (`model.ts:2747`), not a production
user-facing regression.

Pure internal changes (zero behaviour / schema / UX change):

- Browser app runtime (Vite dev, Playwright e2e, production) skips the
  projected-location constraint pass. `narrative:validate` and Vitest
  still run it (`shouldSkipProjectedLocationConstraints`, covered by
  `tests/unit/browser-startup-validation.test.ts`).
- Production browsers also skip remaining `validateSemantics` and Zod
  nearby-systems validation (`shouldSkipNarrativeSemantics`,
  `shouldValidateNearbySystems`); `npm run build` already ran both.
- `projectRevealedEntities` snapshots only locations this chapter
  mutates (`model.ts` copy-on-write), preserving before-images for
  `normalizeOrbitalOrdersForMoment`. Existing unit tests, including
  every-chapter world assertions, stay green.

Local observations after the change (piotr, Europe/Warsaw):

| Check | Before | After |
| --- | --- | --- |
| `npm test` (188 chapters, this branch) | 67.51s, 881 passed | 51.58s wall / 49.35s vitest, 886 passed (5 new policy tests) |
| every-chapter, isolated 188 | 31.9s at 3.70 with book-boundary worlds only | 32.2s isolated at 188 with every-chapter worlds restored |
| every-chapter, full `npm test` 188 | 39.5s | 43.5s (worlds restored on every chapter) |
| star-guard real-corpus, full `npm test` 188 | 16.4s | 2.5s (same `validateNarrativeCorpus` pass; copy-on-write) |
| `narrative:validate` 188 | not separately recorded here (~seconds plus the old constraint cost) | 1.98s |

Scratch merge of this commit with `f3516df` (208 chapters, not
committed to the branch), piotr, Europe/Warsaw, 1 December 2026:

| Check | Before (f3516df profiling / prior e2e proof) | After |
| --- | --- | --- |
| Vite-dev zero-state DCL | 18.4s | 1.08s |
| Vite-dev FCP / canvas | 18.7s / 19.2s | 1.21s / 1.31s |
| Production zero-state DCL | 979ms | 233ms |
| Production FCP / canvas | 1.28s / 1.75s | 304ms / 336ms |
| every-chapter isolated at 3.70 | 31.9s (book-boundary worlds only); 58s before the shared collect | 65.0s with every-chapter worlds restored (still under 90s) |
| star-guard real-corpus isolated at 3.70 | 9.5–10.1s | 1.5s |
| Official 3-browser e2e (workers=2, ports 4211, Vite dev) | 56.3m, 264 passed, 20 timeouts, 2 other failures | 15.4m, 286 passed, 11 skipped, 0 timeouts, 0 other failures |
| CSP (port 4210, after `npm run build`) | first attempt missed `dist/`; retry 3/3 in 43.2s | 3/3 in 16.6s |

The previously budgeted specs all passed well inside their budgets
(atlas 1489 Cr/FF/WK 8.2 / 5.2 / 6.2s, previously 28.1 / 46.2 / 37.7s
under load; 3063 390 11.8 / 6.5 / 5.7s; 3063 1280 9.2 / 6.2 / 6.2s).
WebKit 537 (camera settle) and Firefox 2591 (Reset view tooltip),
which failed on the previous 3.70 proof, both passed.

The 90s every-chapter budget still holds at 3.70 isolated (65s) with
worlds restored; headroom under load through about 3.76 is tighter
than with book-boundary-only worlds, but the assertion coverage is
complete.

### 2026-12-01 (landing nits)

Approved for landing. Nearby-systems Zod now uses the same Vitest guard
and rest-args pattern as the narrative skip helpers, so
`NODE_ENV=production` under Vitest still validates. Trailing blank line
removed. Status set to Done.
