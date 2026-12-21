# BOB-20261221-6E1ERC: release v0.9.2 (Books 3 and 4)

Status: Done
Phase: 5 (publication readiness)
Last updated: 2026-12-21

## Objective and user-visible outcome

Prepare the public release `v0.9.2` of current `master`, which adds Books 3 and 4
and the features listed in the new top entry of `src/release-notes.ts`.
`package.json` and the lockfile's root version become `0.9.2`, so **What's new**
opens once for returning readers and lists 0.9.2 first.

## Authorization

Prepared at the manager's request on 21 December 2026. Wording of the notes awaits
Maciej's approval. Tagging, LAN deploy and public release each need Maciej's
explicit go under `../release-process.md`.

## Binding references

- `../release-process.md`
- `BOB-20261129-4FKP0K-release-0-9-1.md` (previous release)

## Scope

In scope: version bump, release-notes entry, the annotated tag `v0.9.2` on the
landed `master` commit once authorized. Out of scope: code or data changes, the
Sysadmin's build and activation, the LAN deploy.

## Acceptance criteria

1. `package.json` and `package-lock.json` report `0.9.2`.
2. `RELEASE_NOTES[0]` is 0.9.2; older entries unchanged.
3. Numbers checked: books.json chapter counts 61 + 77 + 76 + 67 = 281;
   `src/data/nearby-systems.json` has 421 systems at `v0.9.1` and 502 on `master`.
4. Fast checks, full three-browser e2e and CSP pass; landed with a no-ff merge.

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run build`, `git diff --check`, then the
full e2e and CSP suites via `scripts/land_and_verify.py --e2e`.

## Documentation and generated artifacts

This task file and `src/release-notes.ts`.

## Risks and unresolved decisions

Notes wording pending Maciej's approval. No book text, chapter titles or plot events.

## Implementation notes

Independent review approved b76f68e with no findings; marked Done for landing. Tagging and deploys remain separate steps awaiting Maciej's go.
