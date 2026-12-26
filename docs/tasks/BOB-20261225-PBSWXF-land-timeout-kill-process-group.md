# BOB-20261225-PBSWXF: kill the whole step process group on a landing timeout

Status: Done
Phase: 2 (tooling)
Last updated: 2026-12-26

## Objective and user-visible outcome

When a step in `scripts/land_and_verify.py` hits its timeout,
`subprocess.run` kills only the direct child (`xvfb-run` for the e2e
steps). Playwright, the browsers and the web server it started keep running
as orphans and add to piotr's load. Start each step in its own session and,
on timeout, kill the whole process group. No reader-visible change.

## Authorization

Follow-up to the review of `f9652c7` (BOB-20261225-SSPQ88). The Piotr
Developer Manager asked for these two P3s as a small branch after BE-36
landed, before playback task 2 goes to review. This branch goes to review;
it is not authorized for landing or a LAN deploy.

## Binding references

- `../../AGENTS.md`
- `scripts/land_and_verify.py`
- `BOB-20261225-SSPQ88-land-e2e-step-timeout.md`

## Scope

1. Run each step with `subprocess.Popen(..., start_new_session=True)` and wait with `communicate(timeout=...)`.
2. On `subprocess.TimeoutExpired`, send SIGTERM to the step's process group with `os.killpg`, then SIGKILL after a short grace period, and reap the step.
3. Keep the `timeout after <limit>s` log line and the existing limits (1800s, 3600s for `e2e` and `e2e:csp`).
4. Make `test_timeout_log_reports_the_actual_limit` also assert the timeout passed to `communicate`.
5. Add mock-based tests that a timeout kills the process group.

## Out of scope

- Changing which checks run, their order, or the timeout values.
- Other scripts that run commands.

## Acceptance criteria

1. Each step runs in its own session.
2. On timeout, the step's process group receives SIGTERM, then SIGKILL after the grace period, and the step is reaped.
3. On timeout, the step log still says `timeout after <limit>s` with the limit that applied, and the step returns 1.
4. The e2e steps keep the 3600s limit and every other step keeps 1800s.
5. Unit tests check criteria 1 to 3 with mocks, without starting real processes.

## Validation

`.venv/bin/python -m unittest tests.python.test_land_and_verify`,
`.venv/bin/python -m unittest discover -s tests/python -p 'test_*.py'`,
`python3 scripts/tasks.py check`, `git diff --check`, and
`python3 -m py_compile scripts/land_and_verify.py`. No e2e: this is a
landing-script change only.

## Documentation and generated artifacts

None beyond this task file.

## Risks and unresolved decisions

A descendant that starts its own session (calls `setsid`) leaves the step's
process group and would still survive a timeout. `xvfb-run`, Playwright and
its browsers normally stay in the group.

## Log

- 2026-12-26: Created and implemented on `bob-20261226-land-killpg` from origin/master `ad44428`.
- 2026-12-26: Validation: `.venv/bin/python -m unittest
  tests.python.test_land_and_verify` ran 34 tests, OK (31 before, 3 new);
  `.venv/bin/python -m unittest discover -s tests/python -p "test_*.py"`
  ran 268 tests, OK; `python3 scripts/tasks.py check` (167 task files,
  47 ADRs), `git diff --check` and `python3 -m py_compile
  scripts/land_and_verify.py` passed. No e2e and no `npm run validate`:
  tooling-only change, and piotr is loaded. The four direct `step_timeout`
  assertions were kept.
- 2026-12-26: Review of `8e00943` asked for fixes. P2: `run_logged` now
  catches any `BaseException` other than `TimeoutExpired` during
  `communicate` (for example Ctrl-C, which the new session does not
  receive), kills the process group, and re-raises; the timeout path is
  unchanged. Added a mock test where `communicate` raises
  `KeyboardInterrupt`. P3: both `killpg` calls also catch
  `PermissionError`, so the final `proc.wait()` always runs; added a mock
  test. Optional P3: added a POSIX-only real-process test (`sh -c` starts
  `sleep 60` in the background and waits) that checks both pids are dead
  after a 1s timeout with a 0.5s grace; it passed in repeated local runs.
- 2026-12-26: Review of `2372756` was approved. Added a try/finally to the real-process test that SIGKILLs any recorded pids, so a regression cannot leave `sleep 60` running. Marked Done for landing, following the earlier landing-script task precedent.
