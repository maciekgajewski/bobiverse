#!/usr/bin/env python3
"""Land one reviewed branch from the main checkout, with an auditable log.

This command deliberately has no shortcut for rewriting history.  It is intended
for the exceptional, authorised no-PR landing procedure, not ordinary PR work.
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

REQUIRED_NODE_VERSION = "22.23.1"
NODE_BIN = Path.home() / ".nvm" / "versions" / "node" / f"v{REQUIRED_NODE_VERSION}" / "bin"
EXCERPT_LIMIT = 20
FAST_CHECKS = (
    ("tasks", ["scripts/tasks.py", "check"]),
    ("format:check", ["npm", "run", "format:check"]),
    ("lint", ["npm", "run", "lint"]),
    ("typecheck", ["npm", "run", "typecheck"]),
    ("narrative:manifest", ["npm", "run", "narrative:manifest"]),
    ("test", ["npm", "test"]),
    ("animation-prefix-full", ["npm", "run", "test:animation-prefix-full"]),
    ("data:test", ["npm", "run", "data:test"]),
    ("data:validate", ["npm", "run", "data:validate"]),
    ("narrative:validate", ["npm", "run", "narrative:validate"]),
    ("build", ["npm", "run", "build"]),
    ("git-diff-check", ["git", "diff", "--check"]),
)


class UsageError(Exception):
    """Invalid arguments or repository setup (exit 2)."""


@dataclass
class Step:
    name: str
    log_name: str
    rc: int = 0
    excerpt: list[str] = field(default_factory=list)


@dataclass
class Landing:
    branch: str
    expect_head: str | None
    repo: Path
    out: Path
    master: str
    remote: str
    start: str
    pre_branch: str = ""
    post_branch: str = ""
    local_master: str = ""
    remote_before: str = ""
    remote_after: str = ""
    tree_same: str = "not-run"
    push: str = "not-run"
    branch_deletion: str = "not-run"
    lan: str = "skipped"
    notes: list[str] = field(default_factory=list)
    steps: list[Step] = field(default_factory=list)
    recovery_needed: bool = False
    end: str = ""


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def utc_stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def command_env(repo: Path | None = None) -> dict[str, str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    prefixes: list[str] = []
    if NODE_BIN.is_dir():
        prefixes.append(str(NODE_BIN))
    if repo is not None:
        local_bin = repo / "node_modules" / ".bin"
        if local_bin.is_dir():
            prefixes.append(str(local_bin))
    if prefixes:
        env["PATH"] = os.pathsep.join([*prefixes, env.get("PATH", "")])
    return env


def python_bin(repo: Path) -> str:
    candidate = repo / ".venv" / "bin" / "python"
    return str(candidate) if candidate.exists() else "python3"


def run_git(repo: Path, args: list[str], *, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(["git", *args], cwd=repo, text=True, capture_output=True,
                            check=False, env=command_env(repo))
    if check and result.returncode:
        detail = (result.stderr or result.stdout).strip() or f"exit {result.returncode}"
        raise RuntimeError(f"git {' '.join(args)} failed: {detail}")
    return result


def git_text(repo: Path, *args: str) -> str:
    return run_git(repo, list(args)).stdout.strip()


STEP_TIMEOUT_S = 1800
# The full 3-browser e2e suite now exceeds 30 min on piotr, so only the e2e steps get a longer limit.
E2E_STEP_TIMEOUT_S = 3600
E2E_STEPS = frozenset({"e2e", "e2e:csp"})


def step_timeout(name: str) -> int:
    return E2E_STEP_TIMEOUT_S if name in E2E_STEPS else STEP_TIMEOUT_S


# Seconds a timed-out step's process group gets after SIGTERM before SIGKILL.
KILL_GRACE_S = 5


def kill_process_group(proc: subprocess.Popen[bytes]) -> None:
    """Stop a step together with its descendants (xvfb-run, Playwright, browsers, web server)."""
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except (ProcessLookupError, PermissionError):
        pass
    try:
        proc.wait(timeout=KILL_GRACE_S)
    except subprocess.TimeoutExpired:
        pass
    # The leader may exit on SIGTERM while descendants ignore it, so always SIGKILL the group.
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    proc.wait()


def run_logged(command: list[str], cwd: Path, log_path: Path, timeout: int = STEP_TIMEOUT_S) -> int:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("w", encoding="utf-8") as log:
        # Own session, so a timeout can kill the whole process tree instead of only the direct child.
        proc = subprocess.Popen(command, cwd=cwd, stdout=log, stderr=subprocess.STDOUT,
                                env=command_env(cwd), start_new_session=True)
        try:
            proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            kill_process_group(proc)
            log.write(f"timeout after {timeout}s\n")
            return 1
        except BaseException:
            # The new session does not get the terminal's SIGINT, so Ctrl-C or any
            # other interruption would otherwise leave the whole step running.
            kill_process_group(proc)
            raise
        return proc.returncode


def failure_excerpt(path: Path) -> list[str]:
    if not path.exists():
        return []
    lines = [line.strip() for line in path.read_text(encoding="utf-8", errors="replace").splitlines() if line.strip()]
    preferred = [line for line in lines if any(word in line.lower() for word in ("error", "fail", "fatal", "exception"))]
    return (preferred or lines)[:EXCERPT_LIMIT]


def is_inside(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
    except ValueError:
        return False
    return True


def path_is_ignored(path: str, ignored: list[str]) -> bool:
    clean = path.rstrip("/")
    return any(clean == item.rstrip("/") or clean.startswith(item.rstrip("/") + "/") for item in ignored)


def clean_checkout(repo: Path, ignored: list[str]) -> bool:
    status = git_text(repo, "status", "--porcelain", "--untracked-files=all")
    for line in status.splitlines():
        if line.startswith("?? ") and path_is_ignored(line[3:], ignored):
            continue
        if line:
            return False
    return True


def branch_worktree(repo: Path, branch: str) -> Path | None:
    current: Path | None = None
    current_branch = ""
    for line in git_text(repo, "worktree", "list", "--porcelain").splitlines() + [""]:
        if line.startswith("worktree "):
            current = Path(line[9:])
            current_branch = ""
        elif line.startswith("branch refs/heads/"):
            current_branch = line.removeprefix("branch refs/heads/")
        elif not line and current is not None:
            if current_branch == branch:
                return current
            current = None
    return None


def blob(repo: Path, revision: str, path: str) -> bytes | None:
    """Read a git blob without decoding it; protected files may be binary."""
    result = subprocess.run(["git", "show", f"{revision}:{path}"], cwd=repo,
                            capture_output=True, check=False, env=command_env(repo))
    return result.stdout if result.returncode == 0 else None


def index_blob(repo: Path, path: str) -> bytes | None:
    result = subprocess.run(["git", "show", f":{path}"], cwd=repo,
                            capture_output=True, check=False, env=command_env(repo))
    return result.stdout if result.returncode == 0 else None


def reviewed_tip(repo: Path, branch: str, master: str) -> str:
    """Find the reviewed tip before an update merge that brought in master."""
    tip = git_text(repo, "rev-parse", "--verify", "--end-of-options", branch)
    while run_git(repo, ["rev-parse", "--verify", "--quiet", f"{tip}^2"], check=False).returncode == 0:
        first_parent = git_text(repo, "rev-parse", "--verify", "--end-of-options", f"{tip}^1")
        if run_git(repo, ["merge-base", "--is-ancestor", master, first_parent], check=False).returncode == 0:
            break
        tip = first_parent
    return tip


def check_protected_paths(repo: Path, before: str, after: str, protect: list[str]) -> None:
    for path in protect:
        if blob(repo, after, path) != blob(repo, before, path):
            raise RuntimeError(f"protected path changed while merging master into branch: {path}")


def merge_master_into_branch(landing: Landing, protect: list[str], dry_run: bool) -> None:
    repo = landing.repo
    if run_git(repo, ["merge-base", "--is-ancestor", landing.master, landing.branch], check=False).returncode == 0:
        landing.post_branch = git_text(repo, "rev-parse", "--verify", "--end-of-options", landing.branch)
        landing.notes.append("merge-master-into-branch=already-ancestor")
        return
    if dry_run:
        landing.notes.append("dry-run: would merge master into review branch")
        landing.post_branch = landing.pre_branch
        return
    other = branch_worktree(repo, landing.branch)
    target = other or repo
    if other is not None and other.resolve() != repo.resolve() and not clean_checkout(other, []):
        raise RuntimeError(f"review branch is checked out in dirty worktree: {other}")
    switched = False
    try:
        if target == repo and git_text(repo, "branch", "--show-current") != landing.branch:
            run_git(repo, ["switch", "--", landing.branch])
            switched = True
        result = run_git(target, ["merge", "--no-ff", "--no-commit", "--no-edit", "--", landing.master], check=False)
        if result.returncode:
            run_git(target, ["merge", "--abort"], check=False)
            raise RuntimeError("merging master into review branch needs manual conflict resolution")
        for path in protect:
            if index_blob(target, path) != blob(repo, landing.pre_branch, path):
                run_git(target, ["merge", "--abort"], check=False)
                raise RuntimeError(f"protected path changed while merging master into branch: {path}")
        result = run_git(target, ["commit", "--no-edit"], check=False)
        if result.returncode:
            run_git(target, ["merge", "--abort"], check=False)
            raise RuntimeError("merging master into review branch failed")
    finally:
        if switched:
            run_git(repo, ["switch", "--", landing.master], check=False)
    landing.post_branch = git_text(repo, "rev-parse", "--verify", "--end-of-options", landing.branch)
    check_protected_paths(repo, reviewed_tip(repo, landing.branch, landing.master), landing.post_branch, protect)


def write_e2e_configs(repo: Path, out: Path) -> tuple[Path, Path]:
    """Write disposable configs whose embedded servers never use the development port.

    Chromium runs the full e2e suite; Firefox and WebKit run only the @smoke subset.
    The CSP suite is small and runs in all three browsers.
    """
    out.mkdir(parents=True, exist_ok=True)
    root = str(repo.resolve())
    main = out / "playwright-land.config.cjs"
    csp = out / "playwright-land-csp.config.cjs"
    main.write_text(
        "const { createRequire } = require('node:module');\n"
        f"const requireFromRepo = createRequire({str((repo / 'package.json').resolve())!r});\n"
        "const { defineConfig, devices } = requireFromRepo('@playwright/test');\n"
        "module.exports = defineConfig({\n"
        f"  testDir: {str((repo / 'tests' / 'e2e').resolve())!r},\n"
        "  fullyParallel: false,\n"
        "  workers: 2,\n"
        "  retries: 0,\n"
        "  reporter: [['list'], ['html', { open: 'never' }]],\n"
        "  use: { baseURL: 'http://127.0.0.1:4211', trace: 'retain-on-failure', "
        "screenshot: 'only-on-failure', video: 'retain-on-failure' },\n"
        "  webServer: { command: 'npm run narrative:manifest && ./node_modules/.bin/vite "
        "--host 127.0.0.1 --port 4211 --strictPort', "
        f"cwd: {root!r}, url: 'http://127.0.0.1:4211', reuseExistingServer: false }},\n"
        "  projects: [\n"
        "    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },\n"
        "    { name: 'firefox', grep: /@smoke/, use: { ...devices['Desktop Firefox'], headless: false } },\n"
        "    { name: 'webkit', grep: /@smoke/, use: { ...devices['Desktop Safari'] } },\n"
        "  ],\n"
        "});\n",
        encoding="utf-8",
    )
    csp.write_text(
        "const { createRequire } = require('node:module');\n"
        f"const requireFromRepo = createRequire({str((repo / 'package.json').resolve())!r});\n"
        "const { defineConfig, devices } = requireFromRepo('@playwright/test');\n"
        "module.exports = defineConfig({\n"
        f"  testDir: {str((repo / 'tests' / 'e2e-csp').resolve())!r},\n"
        "  testMatch: 'csp.spec.ts',\n"
        "  fullyParallel: false,\n"
        "  retries: 0,\n"
        "  workers: 1,\n"
        "  timeout: 180000,\n"
        "  reporter: [['list'], ['html', { open: 'never' }]],\n"
        "  use: { baseURL: 'http://127.0.0.1:4210', trace: 'retain-on-failure', "
        "screenshot: 'only-on-failure', video: 'retain-on-failure' },\n"
        "  webServer: { command: 'CSP_PREVIEW_PORT=4210 CSP_PREVIEW_HOST=127.0.0.1 "
        "node scripts/serve-csp-preview.mjs', "
        f"cwd: {root!r}, url: 'http://127.0.0.1:4210', reuseExistingServer: false, timeout: 30000 }},\n"
        "  projects: [\n"
        "    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },\n"
        "    { name: 'firefox', use: { ...devices['Desktop Firefox'], headless: false } },\n"
        "    { name: 'webkit', use: { ...devices['Desktop Safari'] } },\n"
        "  ],\n"
        "});\n",
        encoding="utf-8",
    )
    return main, csp


def run_fast_checks(landing: Landing, e2e: bool) -> bool:
    node = subprocess.run(["node", "-v"], text=True, capture_output=True, check=False, env=command_env(landing.repo))
    if node.returncode or node.stdout.strip() != f"v{REQUIRED_NODE_VERSION}":
        raise UsageError(f"Node {REQUIRED_NODE_VERSION} is required (found {node.stdout.strip() or 'missing'})")
    commands = []
    for name, command in FAST_CHECKS:
        if name == "tasks":
            commands.append((name, [python_bin(landing.repo), *command]))
        elif name == "git-diff-check":
            commands.append((name, ["git", "diff", "--check", f"{landing.remote}/{landing.master}..HEAD"]))
        else:
            commands.append((name, list(command)))
    configs: tuple[Path, Path] | None = None
    if e2e:
        configs = write_e2e_configs(landing.repo, landing.out)
        playwright = str(landing.repo / "node_modules" / ".bin" / "playwright")
        commands.extend((("e2e", ["xvfb-run", "-a", playwright, "test", "--config", str(configs[0])]),
                         ("e2e:csp", ["xvfb-run", "-a", playwright, "test", "--config", str(configs[1]), "--workers=1", "--retries=0"])))
    try:
        for name, command in commands:
            step = Step(name, f"{name.replace(':', '-')}.log")
            log = landing.out / step.log_name
            step.rc = run_logged(command, landing.repo, log, timeout=step_timeout(name))
            if step.rc:
                step.excerpt = failure_excerpt(log)
            landing.steps.append(step)
            if step.rc:
                return False
    finally:
        if configs:
            for config in configs:
                config.unlink(missing_ok=True)
    return True


def format_summary(landing: Landing, passed: bool) -> str:
    lines = [
        f"branch={landing.branch}", f"expect-head={landing.expect_head or '(none)'}",
        f"start={landing.start}", f"pre-merge-branch={landing.pre_branch}",
        f"post-merge-branch={landing.post_branch}", f"local-master={landing.local_master}",
        f"origin-master-before={landing.remote_before}", f"origin-master-after={landing.remote_after}",
        f"TREE_SAME={landing.tree_same}", f"push={landing.push}",
        f"branch-deletion={landing.branch_deletion}", f"lan-deploy={landing.lan}",
    ]
    lines.extend(f"note={note}" for note in landing.notes)
    for step in landing.steps:
        lines.append(f"{step.name} rc={step.rc}")
        for excerpt in step.excerpt:
            lines.append(f"  {excerpt}")
        if step.rc:
            lines.append(f"  log: {landing.out / step.log_name}")
    lines.extend((f"end={landing.end or utc_now()}", f"result={'PASS' if passed else 'FAIL'}", f"logs={landing.out}"))
    return "\n".join(lines) + "\n"


def recovery(landing: Landing) -> str:
    return (f"Recovery (not run): git -C {landing.repo} switch {landing.master}; if the local no-ff "
            f"merge must be undone before pushing, run git -C {landing.repo} reset --keep {landing.remote}/{landing.master}. Do not use --hard.")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Safely land a reviewed branch from the main checkout.")
    parser.add_argument("--branch", required=True)
    parser.add_argument("--repo", type=Path, default=Path.home() / "src" / "bobiverse")
    parser.add_argument("--expect-head")
    parser.add_argument("--protect", action="append", default=[])
    parser.add_argument("--ignore-untracked", action="append", default=["stepper-shots/"])
    parser.add_argument("--e2e", action="store_true")
    parser.add_argument("--lan-deploy", action="store_true")
    parser.add_argument("--keep-branch", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--master", default="master")
    parser.add_argument("--remote", default="origin")
    return parser.parse_args(argv)


def validate_ref_names(repo: Path, branch: str, master: str, remote: str) -> None:
    for label, value in (("--branch", branch), ("--master", master), ("--remote", remote)):
        if not value or value.startswith("-"):
            raise UsageError(f"{label} must be a non-empty name that does not start with '-'")
    for label, value in (("--branch", branch), ("--master", master)):
        if run_git(repo, ["check-ref-format", "--branch", value], check=False).returncode:
            raise UsageError(f"invalid {label} refname: {value}")
    if run_git(repo, ["check-ref-format", "--allow-onelevel", remote], check=False).returncode:
        raise UsageError(f"invalid --remote name: {remote}")
    if branch == master:
        raise UsageError("--branch must not equal --master")


def require_master_checkout(repo: Path, master: str) -> None:
    current = git_text(repo, "branch", "--show-current")
    if current != master:
        raise RuntimeError(
            f"main checkout must be on {master} before no-ff merge "
            f"(on {current or '(detached)'})"
        )


def land(args: argparse.Namespace, landing: Landing | None = None) -> tuple[Landing, bool]:
    repo = args.repo.resolve()
    if not repo.is_dir() or not (repo / ".git").is_dir():
        raise UsageError("--repo must be the main checkout; linked worktrees have a .git file")
    out = (args.out or (Path.home() / "land-verify" / utc_stamp())).expanduser().resolve()
    if is_inside(out, repo):
        raise UsageError("--out must be outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    landing = landing or Landing(args.branch, args.expect_head, repo, out, args.master, args.remote, utc_now())
    validate_ref_names(repo, args.branch, args.master, args.remote)
    if args.dry_run:
        landing.notes.append("dry-run: fetch skipped because it would update refs")
    else:
        run_git(repo, ["fetch", args.remote])
    if not clean_checkout(repo, args.ignore_untracked):
        raise RuntimeError("main checkout is dirty (only configured untracked paths may be ignored)")
    local_branch_exists = not run_git(repo, ["show-ref", "--verify", "--quiet", f"refs/heads/{args.branch}"], check=False).returncode
    branch_ref = args.branch if local_branch_exists else f"{args.remote}/{args.branch}"
    if not local_branch_exists:
        remote_ref = f"refs/remotes/{args.remote}/{args.branch}"
        if run_git(repo, ["show-ref", "--verify", "--quiet", remote_ref], check=False).returncode:
            raise UsageError(f"review branch does not exist: {args.branch}")
    landing.pre_branch = git_text(repo, "rev-parse", "--verify", "--end-of-options", branch_ref)
    if args.expect_head and landing.pre_branch != args.expect_head:
        raise RuntimeError(f"--expect-head mismatch: expected {args.expect_head}, got {landing.pre_branch}")
    if not local_branch_exists:
        if args.dry_run:
            landing.notes.append("dry-run: branch exists only on remote; would create tracking branch")
        else:
            run_git(repo, ["branch", "--track", "--", args.branch, f"{args.remote}/{args.branch}"])
    landing.remote_before = git_text(repo, "rev-parse", "--verify", "--end-of-options", f"{args.remote}/{args.master}")
    landing.remote_after = landing.remote_before
    local_before = git_text(repo, "rev-parse", "--verify", "--end-of-options", args.master)
    resumed = (run_git(repo, ["merge-base", "--is-ancestor", args.branch, args.master], check=False).returncode == 0 and
               run_git(repo, ["diff", "--quiet", args.master, args.branch, "--"], check=False).returncode == 0)
    if local_before != landing.remote_before and not resumed:
        raise RuntimeError(f"{args.master} is not equal to {args.remote}/{args.master}")
    if resumed:
        landing.post_branch = landing.pre_branch
        landing.local_master = local_before
        landing.tree_same = "PASS (resume: existing landing)"
        landing.notes.append("resume: local master already contains review branch with TREE_SAME")
        landing.recovery_needed = local_before != landing.remote_before
    else:
        merge_master_into_branch(landing, args.protect, args.dry_run)
        if args.dry_run:
            landing.notes.append("dry-run: would create no-ff merge, run fast checks, verify remote, push, and delete branch")
            landing.local_master = local_before
            return landing, True
        if run_git(repo, ["merge-base", "--is-ancestor", args.master, args.branch], check=False).returncode:
            raise RuntimeError("updated review branch does not contain master")
        require_master_checkout(repo, args.master)
        check_protected_paths(repo, reviewed_tip(repo, args.branch, args.master), landing.post_branch, args.protect)
        result = run_git(repo, ["merge", "--no-ff", "--no-edit", "--", args.branch], check=False)
        if result.returncode:
            run_git(repo, ["merge", "--abort"], check=False)
            raise RuntimeError("no-ff merge into master failed")
        landing.local_master = git_text(repo, "rev-parse", "HEAD")
        landing.recovery_needed = True
        landing.tree_same = "PASS" if run_git(repo, ["diff", "--quiet", "HEAD", landing.post_branch], check=False).returncode == 0 else "FAIL"
        if landing.tree_same != "PASS":
            raise RuntimeError("TREE_SAME failed: master and updated branch trees differ")
    require_master_checkout(repo, args.master)
    check_protected_paths(repo, reviewed_tip(repo, args.branch, args.master), landing.post_branch, args.protect)
    if not run_fast_checks(landing, args.e2e):
        return landing, False
    if args.dry_run:
        return landing, True
    run_git(repo, ["fetch", args.remote, args.master])
    remote_now = git_text(repo, "rev-parse", "--verify", "--end-of-options", f"{args.remote}/{args.master}")
    if remote_now != landing.remote_before and remote_now != landing.local_master:
        raise RuntimeError(f"{args.remote}/{args.master} advanced after landing; refusing push")
    if remote_now == landing.local_master:
        landing.push = "skipped (remote already at landing SHA)"
        landing.notes.append("resume: push already complete")
    else:
        push = run_git(repo, ["push", args.remote, f"{landing.local_master}:refs/heads/{args.master}"], check=False)
        if push.returncode:
            raise RuntimeError("push failed")
        landing.push = "PASS"
    landing.recovery_needed = False
    remote_line = run_git(repo, ["ls-remote", args.remote, f"refs/heads/{args.master}"]).stdout.split()
    landing.remote_after = remote_line[0] if len(remote_line) >= 2 else "missing"
    if landing.remote_after != landing.local_master or len(remote_line) < 2 or remote_line[1] != f"refs/heads/{args.master}":
        raise RuntimeError("remote verification failed: origin/master does not equal local HEAD")
    if args.keep_branch:
        landing.branch_deletion = "kept"
    else:
        checked = branch_worktree(repo, args.branch)
        if checked is not None and checked.resolve() != repo.resolve():
            raise RuntimeError(f"refusing to delete branch checked out in worktree: {checked}")
        branch_line = run_git(repo, ["ls-remote", args.remote, f"refs/heads/{args.branch}"]).stdout.split()
        if len(branch_line) < 2 or branch_line[0] != landing.pre_branch or branch_line[1] != f"refs/heads/{args.branch}":
            raise RuntimeError("remote review branch changed or is missing; refusing delete")
        # The local review branch may carry a merge of master, so it is not an
        # ancestor of the remote review branch and -d would refuse. The reviewed
        # head must be contained in the pushed master before anything is deleted.
        reviewed = args.expect_head or landing.pre_branch
        if run_git(repo, ["merge-base", "--is-ancestor", reviewed, landing.remote_after], check=False).returncode:
            raise RuntimeError(f"reviewed head {reviewed} is not an ancestor of pushed {args.master}; refusing delete")
        # Commits added to the local review branch after the landing recorded
        # post_branch must not be deleted silently.
        local_tip = git_text(repo, "rev-parse", "--verify", "--end-of-options", f"refs/heads/{args.branch}")
        if local_tip != landing.post_branch and run_git(
            repo, ["merge-base", "--is-ancestor", local_tip, landing.remote_after], check=False
        ).returncode:
            print(
                f"warning: local branch {args.branch} is at {local_tip}, not the landed "
                f"{landing.post_branch}, and is not contained in pushed {args.master}; keeping it and the remote branch",
                file=sys.stderr,
            )
            landing.branch_deletion = "kept (local branch changed after landing)"
            landing.notes.append(f"branch deletion skipped: local {args.branch} moved to {local_tip}")
        else:
            remote_delete = run_git(repo, ["push", args.remote, "--delete", "--", args.branch], check=False)
            if remote_delete.returncode:
                raise RuntimeError("remote branch deletion failed; local branch kept")
            run_git(repo, ["branch", "-D", "--", args.branch])
            landing.branch_deletion = "PASS"
    if args.lan_deploy:
        landing.lan = f"REQUEST: Piotr Sysadmin, deploy {landing.local_master} to LAN site bobiverse.local after Maciej's explicit word."
    return landing, True


def main(argv: list[str] | None = None) -> int:
    landing: Landing | None = None
    try:
        args = parse_args(argv)
        repo = args.repo.resolve()
        if not repo.is_dir() or not (repo / ".git").is_dir():
            raise UsageError("--repo must be the main checkout; linked worktrees have a .git file")
        out = (args.out or (Path.home() / "land-verify" / utc_stamp())).expanduser().resolve()
        if is_inside(out, repo):
            raise UsageError("--out must be outside the repository")
        out.mkdir(parents=True, exist_ok=True)
        landing = Landing(args.branch, args.expect_head, repo, out, args.master, args.remote, utc_now())
        landing, passed = land(args, landing)
        landing.end = utc_now()
        summary = format_summary(landing, passed)
        (landing.out / "summary.txt").write_text(summary, encoding="utf-8")
        print(summary, end="")
        if not passed and landing.recovery_needed:
            print(recovery(landing), file=sys.stderr)
        if args.lan_deploy:
            print(landing.lan)
        return 0 if passed else 1
    except UsageError as error:
        if landing is not None:
            landing.end = utc_now()
            landing.notes.append(f"failure: {error}")
            summary = format_summary(landing, False)
            (landing.out / "summary.txt").write_text(summary, encoding="utf-8")
            print(summary, end="", file=sys.stderr)
            if landing.recovery_needed:
                print(recovery(landing), file=sys.stderr)
        print(f"usage error: {error}", file=sys.stderr)
        return 2
    except Exception as error:  # a landing/check failure gets a durable summary when possible
        if landing is not None:
            landing.end = utc_now()
            landing.notes.append(f"failure: {error}")
            summary = format_summary(landing, False)
            (landing.out / "summary.txt").write_text(summary, encoding="utf-8")
            print(summary, end="", file=sys.stderr)
            if landing.recovery_needed:
                print(recovery(landing), file=sys.stderr)
            return 1
        print(f"setup error: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
