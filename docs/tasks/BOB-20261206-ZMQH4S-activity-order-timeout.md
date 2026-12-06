# BOB-20261206-ZMQH4S: raise the activity-order unit test timeout to 240s

Status: Done
Phase: 2 (tooling)
Last updated: 2026-12-06

## Objective and user-visible outcome

The every-chapter case in `tests/unit/narrative-activity-order.test.ts` has a
90s timeout. On a later Book 4 corpus it still finishes in isolation in about
77s, but the same case exceeds 90s when run inside the full unit suite under
load, which blocked landing. Raise that one test's timeout to 240s. No
reader-visible change.

## Authorization

Requested by the Piotr Developer Manager on 6 December 2026, as a small
separate review branch from origin/master at `b2416a0`. This branch goes to a
one-off review first; it is not authorized for landing or a LAN deploy.

## Binding references

- `../../AGENTS.md`
- `tests/unit/narrative-activity-order.test.ts`

## Scope

1. Change the timeout on `it("matches the reference repeated-scan order for every chapter")` from `90_000` to `240_000`.
2. Update the adjacent comment so it no longer claims a 90s budget.

## Out of scope

Changing the global Vitest timeout, other tests in the file, or the
ordering implementation.

## Acceptance criteria

- That test is the only timeout change, and its budget is 240s.
- Fast checks pass, including a full `npm test` in which that case finishes
  inside 240s.

## Validation

Fast checks (`tasks check`, `format:check`, `lint`, `typecheck`, `npm test`,
`data:validate`, `narrative:validate`, `build`, `git diff --check`). No e2e:
this is a test-timeout change only.

## Documentation and generated artifacts

None beyond this task file.

## Risks and unresolved decisions

A follow-up will profile the per-chapter loop in the activity-order test, fix
the measured bottleneck, and keep every assertion. It is tracked as the next
task.

## Implementation notes

Timeout changed in place on that `it(...)` only. The manager approved `bda3784` with this should-fix; the task is marked Done for landing. In the full `npm test`
run on this branch (base `b2416a0`), the every-chapter case took 86.0s
(85999ms); the file finished in 86.2s. 1121 tests passed.
