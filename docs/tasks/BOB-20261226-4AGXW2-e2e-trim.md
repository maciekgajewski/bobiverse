# BOB-20261226-4AGXW2: trim the landing e2e suite

Status: In progress
Phase: 2 (tooling)
Last updated: 2026-12-26

## Objective and user-visible outcome

Landings with `--e2e` spend about 36 minutes in the browser tests, which run
every spec in Chromium, Firefox and WebKit. Make the landing run the full suite
in Chromium and a tagged smoke subset in Firefox and WebKit, and remove
redundant or literal-constant tests from Maciej's static test audit. No
user-visible change.

## Authorization

Approved by Maciej and relayed by the Piotr Developer Manager on 26 December
2026 (BTD-89). Branch `bob-20261226-e2e-trim` from origin/master at
`a27c830`. Not authorized for landing or deploy.

## Binding references

- `../../AGENTS.md`
- `../development-process.md`, landing with `--e2e`
- `../visual-testing.md`

## Scope

1. Tag a smoke subset with `@smoke`. Firefox and WebKit run only that subset
   in `scripts/land_and_verify.py --e2e`. The subset covers each top-level
   view, date points, playback, CSP and every browser-specific spec.
2. Keep an on-demand full 3-browser run and document it.
3. Apply the static audit: literal-constant assertions, mirror tests
   (`unit/styles.test.ts`, the icon specimen e2e), duplicate checks, and
   logic e2e on Chromium only.
4. Review the slow `App.test.tsx` integration tests with 15 s budgets.

## Out of scope

- Changing CI, which keeps the full suite in all three browsers.
- Removing spoiler-safety, data-contract or validator guards.
- Landing and deploy.

## Acceptance criteria

1. Landing e2e runs Chromium fully and Firefox and WebKit on `@smoke`.
2. The smoke subset covers the areas listed above.
3. An on-demand script runs the full suite in all three browsers.
4. The audit items are applied, or kept with reasons.
5. Landing e2e takes 12 minutes or less.

## Validation

`npm run typecheck`, `npm run lint`, `npm run format:check`,
`python3 scripts/tasks.py check`, `git diff --check`, `npm run test`,
`npm run data:test`, the landing e2e split, and the full 3-browser script.

## Manual browser test checklist (for Maciej)

1. In a checkout of this branch, run `npm run test:e2e:all`. Chromium,
   Firefox and WebKit should each run every spec.
2. Run the landing split command from `docs/visual-testing.md`. Firefox and
   WebKit should run only the `@smoke` tests, and the run should finish in
   about 12 minutes or less.

## Log

- 2026-12-26: Task created.

- 2026-12-26: Implemented the landing split and the static audit on branch
  `bob-20261226-e2e-trim`.
- 2026-12-26: Six unit failures (five App.test Back/Forward tests and
  narrative-equivalence "snapshot not found") reproduced only in this
  worktree. They were not caused by the code: the worktree's node_modules was
  a hardlinked copy, in which a Back traversal took about 18 ms instead of
  about 1 ms, so synchronous assertions ran too early. Restoring the deleted
  trail test did not help, and narrative-equivalence and its snapshot are
  unchanged from master. With node_modules symlinked to the main checkout's,
  the full unit suite passes.
- 2026-12-26: Hardened those five App.test tests by awaiting the heading or
  text that Back/Forward brings back (`findByRole`/`findByText`)
  instead of asserting synchronously. Follow-up: other history tests wait a
  fixed 20 ms (`settle()`) for popstate, which is also load-sensitive.
- 2026-12-26: Removed the Prettier reindent churn. The `@smoke` tags are
  written in test and describe titles, so the e2e diffs hold only intended
  edits.
- 2026-12-26: The travel-line hover e2e was missing from the smoke subset and
  is now tagged.
- 2026-12-26: The first landing-split attempt failed because Vite's watcher
  hit a symlink loop: a stray `~/src/bobiverse/.venv/.venv` symlink pointing
  back to `~/src/bobiverse/.venv`, created at 07:37 CET. It was removed and
  the run repeated.
- 2026-12-26: Results. Unit tests 1372 in 149.8 s before, 1365 in 149.9 s
  after. Full e2e listing 528 before (176 per browser), 504 after (168 per
  browser). Landing split: Chromium 163 passed / 5 skipped, Firefox 42 / 1,
  WebKit 43 / 0, main run 18.6 min; CSP 3 passed in 17.2 s. Total about
  18.9 min, above the 12 min target. Before: 517 passed / 11 skipped in
  35.8 min plus CSP 17.1 s.
- 2026-12-26: Why the split is over 12 min: with 2 workers the summed test
  time is about 2149 s (Chromium 1540 s, Firefox 281 s, WebKit 328 s), so
  about 18 min. Chromium atlas.spec.ts (10.2 min) is not the limit. Getting
  under 12 min needs more landing workers or parallelising atlas.spec.ts,
  which this task does not change.
- 2026-12-26: The smoke subset is 43 of 168 tests per browser, about 26%,
  above the 10-15% aim. The checks that must stay in all three browsers
  (touch and keyboard focus alone is 16 tests, plus back navigation, phone
  layout, picking, playback map layers and views) exceed that share.
- 2026-12-26: Status stays "In progress": the task conventions have no
  separate review status, and "Done" means the PR has merged.
