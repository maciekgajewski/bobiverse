# BOB-20261129-S7EWRT: stall-check cron command

Status: In progress
Phase: process and tooling
Last updated: 2026-11-29

## Objective and user-visible outcome

Add `scripts/stall_check.py`, a cheap cron command that replaces the
manager's hourly agent check. It runs every 15 minutes, is silent when
healthy, and writes machine-readable status plus alert files only when
something is wrong. No reader-visible product change.

## Authorization

The Captain (Maciej) authorised PDM-2 script 3 in the 29 November 2026
go-ahead, relayed by the Piotr Developer Manager, after asking for a plan
before implementation. The manager approved the draft plan and added
conditions on status.json, stale last_run, voice-hub scope, read-only git,
and documenting (not necessarily installing) the crontab. Implementation
is on review branch `bob-20261129-stall-check`. Do not land this branch
in this task. No LAN deploy. Do not change `bob-20261129-land-verify`.

## Binding references

- `../../AGENTS.md`
- `../development-process.md`
- `../engineering-principles.md` (build the lever; encode lessons in structure)
- `../../scripts/extraction_check.py` (command style, summaries, exit codes)
- PDM-2 script 1: `BOB-20261121-ZV3449-extraction-check-command.md`
- PDM-2 script 2 remains on `bob-20261129-land-verify` and is out of scope

## Scope

1. Add `scripts/stall_check.py`, repo default thresholds
   (`scripts/stall_check.defaults.toml`), and
   `tests/python/test_stall_check.py`.
2. Write `~/bobiverse-alerts/status.json` with `{ok, problems[], last_run}`
   on every run. Alert text files are for problems only.
3. Document usage, the crontab line, and an install snippet in
   `docs/development-process.md`. Do not install the crontab in this task
   (none exists yet, and the command is not on master).
4. A `--read-status` (or equivalent) helper flags a stale `last_run`
   (more than 45 minutes old) even if `ok` was true. Each run also reports
   a previous stale `last_run` as a problem.

## Out of scope

- Landing this branch, pushing `master`, or any LAN or production deploy.
- Changing `bob-20261129-land-verify` or landing script 2.
- Voice-hub-specific worktree or task scanning. That is not trivial
  (many worktrees, a different task layout). Generic process checks
  (Codex, e2e, nohup) still apply process-wide.
- Killing processes, fetching, or otherwise writing to git.
- Installing the user crontab.

## Acceptance criteria

1. The command is strictly read-only except for its alert directory. It
   never kills processes and never runs `git fetch` or other git writes.
   Divergence uses existing refs; fetch freshness uses `FETCH_HEAD` mtime.
2. Healthy runs exit 0, update `status.json`, and either remove
   `current.txt` or mark it healthy. They do not write a new
   `stall-*.txt` and do not send mail or network alerts.
3. Problem runs write `stall-<timestamp>.txt` and `current.txt`, set
   `status.json` to `{ok: false, problems: [...], last_run: ...}`, and
   exit 1. A check that cannot be evaluated is a problem, not a pass.
4. Thresholds come from committed repo defaults plus an optional local
   override at `~/.config/bobiverse/stall-check.toml`. No secrets in
   either file.
5. Checks: stale nohup, land, e2e, Codex, generate, or refresh processes
   and stale pid files; bobiverse worktrees or review branches with no
   commit or log activity for N hours while a task is `In progress`;
   local `~/src/bobiverse` `master` diverged from existing
   `origin/master`; `FETCH_HEAD` mtime older than N hours; leftover
   land-verify or e2e lock, temp Playwright, or pid files under
   `~/land-verify/` and `/tmp`; free space on home and `/tmp` below a
   floor; stale previous `last_run`.
6. Offline unit tests use temporary directories and repos and stubbed
   process lists. They must not require a live crontab or network.
7. The crontab line and a copy-paste install snippet are documented.
   The crontab is not installed here.

## Validation

From the worktree, with Node 22.23.1 and `node_modules` / `.venv`:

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

Do not run e2e, a network refresh, or a landing.

## Documentation and generated artifacts

- Usage, crontab line, and install snippet in `docs/development-process.md`.
- Optional `docs/stall-check.cron` containing the crontab line.
- Alert files are runtime artefacts under `~/bobiverse-alerts/` and are
  not committed.

## Risks and unresolved decisions

- Voice-hub worktrees are excluded from worktree and task scanning on
  purpose. Confirm if a later task should add them.
- The crontab is documented, not installed, until this command lands on
  master and the manager asks for it.
