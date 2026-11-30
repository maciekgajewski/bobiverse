# BOB-20261130-SGB1BQ: Speed up corpus-scan unit tests

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-11-30

## Objective and user-visible outcome

Bring the two slow real-corpus unit tests back inside a modest time budget
with headroom, without weakening assertions, sampling chapters, or raising
limits as the only change. No reader-visible behaviour change.

The tests, as observed locally on master `7712063` during a full
`npm test` run (local observations, not CI):

- `unmapped-catalogued-star-guard`: "validates the real corpus after the
  six catalogue-C mappings" finished in 54.3 s against a 60 s limit.
- `narrative-activity-order`: "matches the reference repeated-scan order
  for every chapter" finished in 96.6 s against a 120 s limit.

Both grow with every chapter batch.

## Authorization

The Captain (Maciej), relayed by the Piotr Developer Manager on
30 November 2026 (Europe/Warsaw), authorised this maintenance and test
speed work on review branch `bob-20261130-corpus-scan-speed` from master
`7712063`. Push the branch for review; do not land it. No LAN or
production deploy. `~/extraction-scratch` stays read-only; no book text
leaves the machine.

## Binding references

- `tests/unit/unmapped-catalogued-star-guard.test.ts`
- `tests/unit/narrative-activity-order.test.ts`
- `src/narrative/model.ts` (`validateNarrativeCorpus`,
  `orderNarrativeActivity`, `generateNarrativeWorld`)
- `../development-process.md`

## In scope

1. Create this task file with `python3 scripts/tasks.py new-id` on branch
   `bob-20261130-corpus-scan-speed` from master `7712063`, in its own
   worktree.
2. Profile where the time goes (repeated full-corpus validation, cubic
   per-chapter reference rescans, JSON cloning, world generation).
3. Apply the smallest change that keeps the assertions exactly as strong:
   drop redundant identical-corpus re-validation in the star-guard test;
   replace the cubic reference scan with an equivalent incremental
   (indegree) form that yields the same pick sequence, and keep a
   comparison against the original cubic scan on a mid-corpus prefix plus
   the existing fixtures.
4. Keep modest timeouts with headroom. Record before and after timings
   in Evidence as local observations.
5. Run the fast checks only (task check, format, lint, typecheck, unit,
   data and narrative validate, build). No e2e unless UI code is touched.
6. Push the review branch with no force. Do not land it.

## Out of scope

- Landing the branch, a LAN or production deploy, or any force push.
- Weakening coverage, sampling or skipping chapters, or raising limits
  without a real speed-up.
- Changing chapter, candidate, or astronomy data, or any UI code.
- Editing `~/extraction-scratch` or copying book text off the machine.

## Acceptance criteria

- Both named tests still cover every chapter or every listed mapped
  location; they do not sample, skip, or weaken assertions.
- Timeouts stay modest and leave headroom after the speed-up.
- Fast checks pass: `python3 scripts/tasks.py check`, `format:check`,
  `lint`, `typecheck`, `npm test`, `data:test`, `data:validate`,
  `narrative:manifest`, `narrative:validate`, `build`, and
  `git diff --check`.
- The review branch is pushed (no force) and is not landed.

## Validation

Fast checks only, as listed under Acceptance criteria. Isolated timings
of the two tests and the full `npm test` duration are recorded in
Evidence as local observations.

## Documentation and generated artifacts

This task file is the only documentation change. No generated artifacts
and no ADR update.

## Known risks

- The activity-order test must keep comparing production order to the
  pre-JD5VFR pick semantics (available set, then the same tie-order
  minimum), not silently become a second copy of the production Kahn
  implementation. The cubic scan is retained as a cross-check on a
  mid-corpus prefix and on the existing fixtures.
- Full-corpus `validateNarrativeCorpus` still costs several seconds,
  mostly Ajv structure validation, so the star-guard budget must leave
  headroom when `npm test` runs files in parallel.

## Evidence of completion

Review branch `bob-20261130-corpus-scan-speed` from master `7712063`.
Logs: `/home/grok-developer/land-verify/corpus-scan-profile/` and
`/home/grok-developer/land-verify/corpus-scan-speed/`. All timings
below are local observations on piotr (Europe/Warsaw), not CI.

### Profile (before the change)

On this worktree at `7712063`, an isolated profiler (not committed)
showed 168 chapters and 2477 activities in the last chapter:

- `structuredClone` of the real corpus: 8.1 ms.
- `validateNarrativeCorpus` on the real corpus: 5657 ms, then 5549 ms
  on the same object (no cache). Six deep-clone-and-validate loops:
  33856 ms. Six shallow-copy-and-validate loops: 33369 ms. Cloning is
  not the cost; each validation is.
- The six catalogue-C IDs are already absent from
  `unmappedStarAllowlist`, so those six extra validations were
  repeating the first check on an identical allowlist.
- Per-chapter production costs at chapter 3.30: collect 12.5 ms,
  `orderNarrativeActivity` 86.7 ms, `generateNarrativeWorld` 160.5 ms.
  A cubic-loop stand-in on the last chapter was 2532 ms; the real
  reference scan is slower because `referencePrecedes` (date parsing
  and range comparison) is far more expensive than the stand-in, and
  it was re-run on every chapter prefix.

### Change

- Star-guard: keep the real-corpus `validateNarrativeCorpus` call, the
  six "not on the allowlist" assertions, and the exact remaining
  allowlist `["location:gamma-leporis-a"]`. Drop the six redundant
  clone-filter-validate loops. Timeout 60 s → 20 s.
- Activity order: keep the original cubic repeated-scan as
  `referenceOrderRepeatedScan`. Use an equivalent incremental indegree
  form as `referenceOrder` (same available set and tie-order pick at
  every step, O(n²) precedes queries). The every-chapter test still
  compares production order and world activity to that reference for
  every chapter. A new mid-corpus prefix test (first 20 chapters) and
  the existing fixtures, including the cycle case, check that the two
  reference implementations agree. Timeout 120 s → 60 s, then 90 s in
  the approved fold-in (see below).

### Timings (local observations)

Before, from the full `npm test` on the `7712063` tree (verbose
reporter, `book3-3.21-3.30-checks/test.log`):

- "validates the real corpus after the six catalogue-C mappings":
  54.343 s against a 60 s limit.
- "matches the reference repeated-scan order for every chapter":
  96.559 s against a 120 s limit.
- Full `npm test`: 111.16 s (880 tests). A default-reporter run of
  the same tree was 103.86 s, with those tests at 55.520 s and
  88.161 s.

After, isolated (the two files only, verbose reporter):

- Star-guard real-corpus test: 5.814 s.
- Every-chapter activity-order test: 30.180 s.
- Mid-corpus cubic cross-check: 56 ms.

After, full `npm test` on this branch (default reporter):

- Star-guard real-corpus test: 11.936 s against a 20 s limit.
- Every-chapter activity-order test: 44.857 s against a 60 s limit.
- Full `npm test`: 60.52 s (881 tests; one added equivalence check).

### Fast checks (reviewed head `a99ca00`)

All rc=0: `python3 scripts/tasks.py check`, `format:check`, `lint`,
`typecheck`, `npm test`, `data:test`, `data:validate`,
`narrative:manifest`, `narrative:validate`, `build`, and
`git diff --check`. No e2e (no UI code changed).

### Approved fold-in

The review of `a99ca00` was approved with two fold-ins, applied before
landing:

1. Raise the every-chapter activity-order limit from 60 s to 90 s. The
   reviewer measured 40.1 s under full parallel vitest load (local
   observation). The earlier local full-`npm test` figure on this
   branch was 44.857 s.
2. In the mid-corpus reference-agreement test and the every-chapter
   production-versus-reference check, compare output records by object
   identity (`toBe` on the same `collected` records), not just by
   activity keys, so swaps between exact ties are pinned. The
   world-activity assertion is unchanged: those records are
   `structuredClone` copies, so they cannot share identity with the
   reference list.

Post-fold-in fast checks (local observations, default reporter, this
fold-in tree; logs in `/home/grok-developer/land-verify/corpus-scan-speed-foldin/`):

- Star-guard real-corpus test: 12.277 s against a 20 s limit.
- Every-chapter activity-order test: 45.803 s against a 90 s limit.
- Full `npm test`: 61.89 s (881 tests).

All fast-check commands rc=0: `python3 scripts/tasks.py check`,
`format:check`, `lint`, `typecheck`, `npm test`, `data:test`,
`data:validate`, `narrative:manifest`, `narrative:validate`, `build`,
and `git diff --check`. No e2e (tests and this task file only). Status
is Done; landing on master follows this fold-in.
