# BOB-20261206-RHYRNS: speed up the activity-order every-chapter unit test

Status: Done
Phase: 2 (tooling)
Last updated: 2026-12-06

## Objective and user-visible outcome

The every-chapter case in `tests/unit/narrative-activity-order.test.ts` still
takes 67–95s after Book 4, which is why BOB-20261206-ZMQH4S raised its timeout
to 240s. Profile the per-chapter loop, fix the measured bottleneck, keep every
assertion and the full every-chapter coverage, and lower the timeout to a
modest budget. No reader-visible change.

## Authorization

Requested by Maciej Gajewski on 6 December 2026, as a follow-up recorded in
BOB-20261206-ZMQH4S, on review branch `bob-20261206-activity-order-speed` from
origin/master at `04b9db8`, rebased onto `66c2832` before the checks. The
manager approved `51d848a` with a should-fix (frontier cycle detection).
Landing of that fix is authorized; no LAN or production deploy.
`~/extraction-scratch` stays read-only; no book text leaves the machine.

## Binding references

- `../../AGENTS.md`
- `tests/unit/narrative-activity-order.test.ts`
- `docs/tasks/BOB-20261206-ZMQH4S-activity-order-timeout.md`

## Scope

1. Create this task file with `python3 scripts/tasks.py new-id` on branch
   `bob-20261206-activity-order-speed` from origin/master `04b9db8`, in its
   own worktree.
2. Profile the every-chapter loop and record where the time goes.
3. Fix the measured bottleneck in the test harness if that is where the time
   goes: build shared state once, compute the independent reference
   incrementally, and cache data loading. Keep every assertion and full
   every-chapter coverage. Do not weaken the reference into a copy of the
   production orderer.
4. If the bottleneck is in production code (a real app performance issue),
   fix it there with tests and say so.
5. Lower the timeout to about 3× the new runtime, with a 30s minimum.
6. Run the fast checks, including one full `npm test`. No e2e unless
   production code changes.

## Out of scope

A LAN deploy, production ordering or world-generation changes unless
profiling shows they are the bottleneck, and any corpus or extractor data
edits.

## Acceptance criteria

- The every-chapter case still compares production order to an independent
  reference for every chapter, including the world soft-ceiling cut, and keeps
  the mid-corpus fresh-collect guard and the other cases in the file.
- The measured test-harness bottleneck is fixed; a profile finding and
  before/after timings are recorded in this file.
- The case timeout is about 3× the new runtime, and at least 30s.
- Fast checks pass, including a full `npm test`.

## Validation

Fast checks (`tasks check`, `format:check`, `lint`, `typecheck`, `npm test`,
`data:validate`, `narrative:validate`, `build`, `git diff --check`). No e2e:
only the unit test and this task file change.

## Documentation and generated artifacts

This task file only.

## Risks and unresolved decisions

None. The moment-frontier reference is an equivalent form of the repeated-scan
ready set for dated records (a total preorder when acyclic) plus always-ready
undated records. It is checked against the incremental Kahn form at chapter
2.10, at the last chapter, on a 20-chapter prefix, and on the undated fixture.
It is not the full-corpus order restricted to a prefix. After review, the
frontier also throws the same cycle error as the Kahn, repeated-scan, and
production sorts when the dated tournament is inconsistent, asserted on the
existing precision-overlap fixture.

## Implementation notes

Isolated profile on origin/master `04b9db8` (Book 4 through 4.44, 258
chapters), `vitest run tests/unit/narrative-activity-order.test.ts`: the
every-chapter case took 77.1s (file 81.3s). Per-chapter buckets: filter 23ms,
reference order 34.9s, `orderNarrativeActivity` 16.6s,
`generateNarrativeWorld` 22.1s, comparisons 3.4s. One world at chapter 4.44
took 240ms, which is not an app-level bottleneck, so production code was left
alone.

The 34.9s reference cost was an O(n²) precedes-graph rebuild on every prefix.
The harness now sorts dated records once and walks an equivalent
moment-frontier ready set on each prefix (undated records plus the current
moment-minimum dated bucket). After the change the same isolated case
finished in 45.5s (file 49.6s). The remaining time is the production calls
the test must keep. In a full `npm test` run on this branch (base `66c2832`)
the file took 63.5s (63497ms); 1153 tests passed. Timeout is 190s, about 3×
that full-suite file time.

Should-fix after approval of `51d848a`: `referenceOrderFrontier` is now
checked on the precision-overlap cycle fixture and throws the same error
as the other references. Cycle detection is a linear-extension check on
the once-sorted dated list (a backward precedes edge), not a per-chapter
O(n²) rebuild, so the speed gain is kept. Isolated and full-suite timings
after this fix are recorded at landing if they change meaningfully.
Isolated re-run after the should-fix: every-chapter 45.3s (file 49.4s),
unchanged from 45.5s / 49.6s.
