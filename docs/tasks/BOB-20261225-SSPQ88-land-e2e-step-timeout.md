# BOB-20261225-SSPQ88: give the landing e2e steps a 3600s timeout

Status: Done
Phase: 2 (tooling)
Last updated: 2026-12-25

## Objective and user-visible outcome

`scripts/land_and_verify.py` runs every check step with a hard 1800s timeout.
The full 3-browser e2e suite now takes about 31.5 minutes on piotr, so
landings with `--e2e` are stopped by the step timeout even when every test
passes. Give the e2e steps (`e2e` and `e2e:csp`) a 3600s limit and keep
1800s for every other step. No reader-visible change.

## Authorization

Requested by the Piotr Developer Manager on 25 December 2026, as a small
separate review branch from origin/master at `f49c277`. This branch goes to a
one-off review first; it is not authorized for landing or a LAN deploy.

## Binding references

- `../../AGENTS.md`
- `scripts/land_and_verify.py`

## Scope

1. Add a per-step timeout in `run_logged`: 3600s for `e2e` and `e2e:csp`, 1800s otherwise.
2. Make the timeout log line report the actual limit.
3. Add a one-line comment explaining why the e2e steps get longer.
4. Add unit tests for the per-step limits and the log line.

## Out of scope

- Changing which checks run, their order, or any test's own timeout.
- Speeding up the e2e suite.

## Acceptance criteria

1. The `e2e` and `e2e:csp` steps run with a 3600s timeout.
2. Every other step keeps the 1800s timeout.
3. On expiry, the step log says `timeout after <limit>s` with the limit that applied.
4. A unit test checks criteria 1 to 3.

## Validation

`.venv/bin/python -m unittest tests.python.test_land_and_verify`,
`python3 scripts/tasks.py check`, `git diff --check`, and
`python3 -m py_compile scripts/land_and_verify.py`. No e2e: this is a
landing-script timeout change only.

## Documentation and generated artifacts

None beyond this task file.

## Risks and unresolved decisions

A landing with `--e2e` can now take up to about an hour longer in the worst
case if an e2e step hangs until its limit.

## Log

- Review of `f9652c7` was approved with no P1 or P2 findings; the Piotr
  Developer Manager approved landing it as it is on 25 December 2026.
- Two P3 follow-ups are deferred to a small branch after BE-36 lands: kill the
  whole process group on a step timeout (`start_new_session=True` plus
  `os.killpg`), and assert the `timeout` kwarg passed to `subprocess.run` in
  `test_timeout_log_reports_the_actual_limit`.
- Validation before landing: `.venv/bin/python -m unittest
  tests.python.test_land_and_verify` ran 31 tests, OK; `python3
  scripts/tasks.py check`, `git diff --check` and `python3 -m py_compile
  scripts/land_and_verify.py` all passed. No e2e: tooling-only change.
- Marked Done for landing, following the earlier playback task 1 precedent.
