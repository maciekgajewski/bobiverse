# BOB-20261224-3FBJDY: shelved placeholder for ADR-0043

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-24

## Objective and user-visible outcome

Keep `python3 scripts/tasks.py check` passing once the date-point ADR (0044, on its own branch) lands. ADR-0043
exists only on the parked branch `bob-20261206-adr-replicant-child` (`f9212b8`),
so master has a gap at 0043. Add a placeholder
`docs/adrs/0043-biological-child-of-replicant.md` with status `Shelved` that
points to that branch and commit. No user-visible change.

## Authorization

The Piotr Developer Manager decided on 24 December 2026 to keep the date-point ADR (0044) and to
treat ADR-0043 as shelved, not abandoned. Work is on review branch
`bob-20261224-adr-0043-shelved-stub` from `origin/master` (`1b04666`). Review
comes before landing; no deploy is authorized.

## Binding references

- `../adrs/README.md` (naming, statuses, template)
- `AGENTS.md` §Task and ADR workflow

## Scope

1. Add the `Shelved` ADR status to `scripts/tasks.py` validation and to the
   status list in `../adrs/README.md`, with a unit test in
   `tests/python/test_tasks.py`. `Shelved` was not an allowed status before.
2. Add the placeholder ADR-0043.
3. Add this task file.

## Out of scope

- Changing, pushing or landing the parked branch.
- Landing the date-point ADR.
- Any app code or data change.

## Acceptance criteria

1. `docs/adrs/0043-biological-child-of-replicant.md` has the parked ADR's title
   and slug, status `Shelved`, a date, and names the branch and commit.
2. `python3 scripts/tasks.py check` passes on this branch, and passes on
   the date-point ADR branch merged with this branch.
3. `npm run format:check`, `npm run data:test` and `git diff --check` pass.

## Validation

- `python3 scripts/tasks.py check`
- `npm run data:test`
- `npm run format:check`
- `git diff --check`

## Documentation and generated artifacts

- This task file, the placeholder ADR, and the README status list.

## Risks and unresolved decisions

- The parked branch adds the same path
  `docs/adrs/0043-biological-child-of-replicant.md`, so un-shelving it later
  conflicts with this placeholder. Resolve by replacing the placeholder with the
  parked ADR in a normal merge or a new commit, never by force-pushing.

## Implementation notes

Independent review approved 3e1749f with no findings needing a change (one nit); marked Done for landing. No deploy.
