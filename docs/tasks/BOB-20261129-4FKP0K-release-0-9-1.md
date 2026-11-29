# BOB-20261129-4FKP0K: release v0.9.1 (Book 2 and the fuller map)

Status: In progress
Phase: 5 (publication readiness)
Last updated: 2026-11-29

## Objective and user-visible outcome

Prepare the public release `v0.9.1` of current `master`, which adds Book 2 and the
expanded map. `package.json` (and the lockfile's root version) become `0.9.1`, and
`src/release-notes.ts` gets a new top entry, so **What's new** opens once for
returning readers and lists 0.9.1 first:

- Summary: "Book 2 is now in the companion, and the map is substantially fuller."
- Three highlights, worded by the Captain via the manager: all 77 chapters of
  Book 2 (138 in all); the map grows from 277 to 421 nearby systems after six
  story stars were placed and their 20-light-year neighbourhoods added from GCNS
  and CNS5; general data display improvements and fixes.

## Authorization

The Captain (Maciej) gave his explicit go on 29 November 2026 ("Go for 0.9.1!"),
relayed by the Piotr Developer Manager, for the public release of Book 2 plus
current `master`. No LAN deploy in this task without the Captain's word.

## Binding references

- `../release-process.md`
- `../development-process.md`
- `BOB-20261115-M0MP2Y-release-readiness.md` (version and What's new design)

## Scope

In scope: the version bump, the release-notes entry, tests that pin the newest
version, the annotated tag `v0.9.1` on the landed `master` commit.

Out of scope: any code, data or chapter change; the Sysadmin's public build and
activation (`~grok-sysadmin/bin/bobiverse-release`); the LAN deploy.

## Acceptance criteria

1. `package.json` and `package-lock.json` report `0.9.1`.
2. `RELEASE_NOTES[0]` is 0.9.1 with exactly the summary and three highlights above;
   the 0.9.0 entry is unchanged below it.
3. Numbers checked against the repository: 61 Book 1 + 77 Book 2 chapter files
   (138); `src/data/nearby-systems.json` has 277 systems at `v0.9.0` and 421 on
   `master`.
4. Fast checks, full three-browser e2e and the CSP suite pass.
5. Landed with a no-ff merge, pushed without force; `v0.9.1` is an annotated tag on
   that commit, pushed without force.

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run data:test`, `npm run data:validate`,
`npm run narrative:validate`, `npm run build`, `git diff --check`, then
`npx playwright test` (chromium, firefox, webkit) and the CSP config.

## Documentation and generated artifacts

None beyond this task file and `src/release-notes.ts`.

## Risks

Public build and activation are the Sysadmin's step under the release process;
this task ends at the pushed tag.
