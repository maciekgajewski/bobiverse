# BOB-20261204-QE0EJM: make `npm run typecheck` check the project

Status: In progress
Phase: 2 (tooling)
Last updated: 2026-12-04

## Objective and user-visible outcome

The root `tsconfig.json` is a solution file (`files: []` plus references to
`tsconfig.app.json` and `tsconfig.node.json`), so `tsc --noEmit` checks nothing
and `npm run typecheck` always passes. Make the script type-check both projects
(`src` and `tests`, and the Vite/Vitest/Playwright configs and `scripts`). Only
`npm run build` ran `tsc -b` before. No reader-visible change.

## Authorization

Requested by Maciej Gajewski on 4 December 2026, relayed by the Piotr Developer
Manager, as a small separate review branch. Recreated on origin/master at `9a43ade` after parent-source and transit-initial-destination landed. Landing is authorized; no LAN deploy.

## Binding references

- `../../AGENTS.md`
- `package.json` (`typecheck`, `build`, `pretest`)
- `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`

## Scope

1. `typecheck` becomes `npm run narrative:manifest && tsc -b`. `src/narrative/runtime.ts`
   imports the generated, git-ignored `generated/narrative/chapter-manifest.json`;
   without it a fresh checkout fails with TS2307, so the script generates it first
   exactly as `build` and `pretest` do.
2. Fix any type error that `tsc -b` reports on master. At `9a43ade` (and earlier at `da829f5`) it reports none once the manifest exists, so no source change is needed.

## Out of scope

Changing compiler options, adding projects, or CI wiring.

## Acceptance criteria

- `npm run typecheck` exits non-zero on a deliberate type error in `src`, in
  `tests` and in a `scripts` file, and zero on a clean tree.
- Fast checks pass.

## Validation

Deliberate type errors in each project; fast checks (`format:check`, `lint`,
`typecheck`, `npm test`, `data:validate`, `narrative:validate`, `data:test`,
`tasks check`, `build`, `git diff --check`). No e2e: only the script changes.

## Documentation and generated artifacts

None. The script change is described here.

## Risks and unresolved decisions

None. A later type error on a branch now fails `typecheck`, not only `build`.

## Implementation notes

`package.json` `typecheck` is `npm run narrative:manifest && tsc -b`. Confirmed a deliberate type error in `src/narrative/model.ts`, `tests/unit/app-history.test.ts`, and `scripts/narrative-cli.ts` each fails the script, and a clean tree passes. No type errors on `9a43ade` after generating the manifest.
