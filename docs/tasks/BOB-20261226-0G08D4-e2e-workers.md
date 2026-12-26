# BOB-20261226-0G08D4: tune the landing e2e worker count

Status: In progress
Phase: 2 (tooling)
Last updated: 2026-12-26

## Objective and user-visible outcome

After the landing e2e split (BOB-20261226-4AGXW2), the landing browser run with
2 workers took about 18.6 minutes, above the 12 minute target. Measure the
landing split with 3 and 4 Playwright workers and set the landing worker count
to the lowest value that finishes in 12 minutes or less and is stable. No
user-visible change.

## Authorization

Requested by the Piotr Developer Manager on 26 December 2026 (BTD-90), as a
follow-up to the e2e trim. Branch `bob-20261226-e2e-workers` from
origin/master at `c2a4769`. Not authorized for landing or deploy.

## Binding references

- `../../AGENTS.md`
- `../visual-testing.md`, landing split
- `BOB-20261226-4AGXW2-e2e-trim.md`

## Scope

1. Measure the landing split (full Chromium, `@smoke` in Firefox and WebKit,
   as `scripts/land_and_verify.py` generates it) with 3 and 4 workers, two
   runs each, recording wall time and failures or flakes.
2. Pick the lowest count that is at or under 12 minutes and stable.
3. Change the landing worker count in `scripts/land_and_verify.py` and its
   Python test, and document the result.

## Out of scope

- Splitting `atlas.spec.ts` (fallback only if neither count is stable).
- Changing CI worker counts or the CSP suite worker count.
- Landing and deploy.

## Acceptance criteria

1. Four measurements (3 and 4 workers, two runs each) are recorded with wall
   time and failures.
2. The landing worker count is the lowest stable count at or under 12 minutes,
   or the fallback is reported if neither is stable.
3. `npm run lint`, `npm run typecheck`, `npm run format:check`,
   `python3 scripts/tasks.py check` and the Python tests pass.

## Validation

`npm run lint`, `npm run typecheck`, `npm run format:check`,
`python3 scripts/tasks.py check`, `npm run data:test`, and the timed
landing-split measurement runs.

## Documentation and generated artifacts

Update `docs/visual-testing.md` if it states the landing worker count. No
generated artifacts are committed.

## Known risks

- More workers can starve software WebGL and cause timeouts or flakes.
- Other jobs on the host can slow a measurement.

## Manual browser test checklist (for Maciej)

1. No user-visible change. Optionally, run the landing split command from
   `docs/visual-testing.md` and confirm it passes and finishes in about
   12 minutes or less.

## Log

- 2026-12-26: Task created.
