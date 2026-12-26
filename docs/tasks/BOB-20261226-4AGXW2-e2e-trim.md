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
