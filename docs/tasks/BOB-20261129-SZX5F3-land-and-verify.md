# BOB-20261129-SZX5F3: land-and-verify command for no-PR landings

Status: In progress
Phase: process and tooling
Last updated: 2026-11-29

## Objective and user-visible outcome

Replace the hand-run no-PR landing sequence with one command,
`scripts/land_and_verify.py`, that merges a reviewed branch into the main
checkout, runs the standard checks, pushes `master` without force, and
writes a stand-alone summary of SHAs and per-check return codes. No
reader-visible change. LAN deploy stays optional and off by default, and
the command never deploys itself.

## Authorization

The Captain (Maciej) authorised this work on 29 November 2026, relayed by
the Piotr Developer Manager: resume PDM-2 script 2, land-and-verify, with
the LAN deploy step optional and off by default because a LAN deploy needs
Maciej's explicit word. Implementation on review branch
`bob-20261129-land-verify` is authorised. Landing waits on independent
review. No LAN deploy in this task.

## Binding references

- `../../AGENTS.md`
- `../development-process.md`
- `../engineering-principles.md` (build the lever; encode lessons in structure)
- `../../scripts/extraction_check.py` (command style, summaries, exit codes)
- PDM-2 script 1: `BOB-20261121-ZV3449-extraction-check-command.md`

## Scope

1. Add `scripts/land_and_verify.py` and `tests/python/test_land_and_verify.py`.
2. Document usage, the optional LAN step, and recovery in
   `docs/development-process.md`.
3. Record a short draft-only plan for PDM-2 script 3 (cron stall check) in
   this task file. Do not implement script 3 here.

## Out of scope

- Landing this branch, pushing `master`, or running a LAN or production
  deploy.
- Implementing the cron stall check (script 3).
- Changing chapter data, astronomy pins, or the Prettier JSON writer branch.
- Running e2e in this review branch's own fast-check pass (pipeline and
  tooling only; the landing command supports `--e2e` for later landings).

## Acceptance criteria

1. Preconditions fail loudly: the target checkout is the main checkout and
   is clean, except for a configurable untracked ignore list that defaults
   to `stepper-shots/`; after fetch, `master` equals `origin/master`; the
   review branch exists; optional `--expect-head` matches the branch head.
2. Merge `master` into the review branch; never rebase. Fail if conflicts
   need manual resolution. Optional `--protect` paths must keep unchanged
   bytes compared with the pre-merge branch head.
3. `git merge-base --is-ancestor` of `master` into the updated branch,
   then `git merge --no-ff` into `master`, then TREE_SAME:
   `git diff --quiet HEAD <merged branch head>`.
4. Run the standard fast checks: `tasks.py check`, `format:check`, lint,
   typecheck, `narrative:manifest`, `npm test`, `data:test`,
   `data:validate`, `narrative:validate`, build, and `git diff --check`.
   With `--e2e`, also run the full 3-browser e2e plus CSP on temporary
   configs using ports 4211 and 4210. Never use port 5173.
5. `git push origin master` with no force option. Verify with `ls-remote`
   that the remote equals local HEAD. Delete the branch locally and
   remotely unless `--keep-branch` is given.
6. `--lan-deploy` only prints the Sysadmin deploy request. It never
   deploys. The flag is off by default. Documentation states that a LAN
   deploy requires Maciej's explicit word.
7. `--dry-run` makes no ref, merge, push, or branch-delete changes.
   The command is safe to resume. A failure before the push leaves
   `master` recoverable and prints exact recovery steps. The command never
   runs `git reset --hard`. A summary file records SHAs and per-check `rc`
   values.
8. Unit tests against a temporary bare origin plus clone cover:
   preconditions, a refused dirty tree, TREE_SAME, no force push, a
   refused diverged origin, and the LAN step off by default.

## Validation

From the worktree, with Node 22.23.1 and `node_modules` / `.venv` available:

- `python3 scripts/tasks.py check`
- `npm run format:check`
- `npm run lint`
- `npm run typecheck`
- `npm run narrative:manifest`
- `npm test`
- `npm run data:test`
- `npm run data:validate`
- `npm run narrative:validate`
- `npm run build`
- `git diff --check`

Do not run a network refresh, e2e, or a landing of this branch.

## Documentation and generated artifacts

- Usage and recovery notes in `docs/development-process.md`.
- Logs and `summary.txt` are written to `--out` (default
  `~/land-verify/<timestamp>`), outside the repository.
- This task file is the tracking record, including the draft script 3 plan.

## Risks and unresolved decisions

- The review branch may be checked out in another worktree. The command
  must merge `master` into that branch without checking it out in the main
  checkout when that would fail, and must refuse to land from a worktree
  rather than the main checkout.
- `--e2e` must never start a server on 5173, even if `npm run dev` and the
  committed Playwright config use that port.
- No remaining product decision. Landing waits on independent review.

## Follow-on (draft only): PDM-2 script 3, cron stall check

Draft plan, not implemented in this task.

The stall check is a small Python command, in the same style as
`extraction_check` and `land_and_verify`, run from a `grok-developer`
user crontab on piotr (for example every 15 minutes). It is quiet when
everything is healthy: exit 0, no mail, and no new alert file. It alerts
only when it finds a problem.

What it checks, with thresholds in a config file such as
`~/.config/bobiverse/stall-check.toml` or a repo-defaults file plus a
local override (no secrets in the config):

- Nohup or long-running land, e2e, Codex, generate, or refresh processes
  older than a timeout, including stale pid files whose process is gone
  or still running past the limit.
- Worktrees or review branches with no new commit, refetch, or log
  activity for N hours while a task file is still `In progress`.
- Local `~/src/bobiverse` `master` diverged from `origin/master`, or a
  fetch that has not succeeded for N hours.
- Leftover land-verify or e2e lock files, temporary Playwright configs,
  or pid files under `~/land-verify/` and `/tmp`.
- Disk space on the home and `/tmp` filesystems below a free-space floor.

How it alerts, with no new credentials: write a durable alert file under
`~/bobiverse-alerts/` (for example `stall-YYYYMMDDTHHMMSSZ.txt` plus a
stable `current.txt`) that an existing agent routine can poll. Optionally
also append a single line to a local log. Do not send email, Slack, or
other network messages unless a later task adds an already-authorized
channel. When the problem clears, remove or mark `current.txt` healthy so
the routine does not keep paging.

The command should be idempotent, read-only with respect to git refs and
worktrees, and safe if a check cannot be evaluated (report that as a
problem, do not pretend to be healthy). Implementation waits for a later
task after this plan is accepted.
