#!/usr/bin/env python3
"""Report cheap, local signs that Bobiverse work has stalled.

This command only reads the repository and process table.  Its sole writes are
status and alert files beneath the selected alert directory.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

DEFAULTS = Path(__file__).with_name("stall_check.defaults.toml")
PROCESS_MARKERS = (
    "codex exec",
    "playwright",
    "xvfb-run",
    "nohup",
    "land_and_verify",
    "data:generate",
    "astronomy refresh",
    "refresh_astronomy",
    "data:refresh",
)
PID_RE = re.compile(r"^\s*(\d+)\s*$")
TASK_STATUS_RE = re.compile(r"^Status:\s*In progress\s*$", re.MULTILINE)

FUTURE_LAST_RUN_MINUTES = 5


class UsageError(Exception):
    """Invalid invocation or configuration."""


@dataclass(frozen=True)
class Settings:
    long_process_minutes: int = 120
    worktree_inactive_hours: int = 8
    fetch_max_age_hours: int = 8
    min_free_mib: int = 1024
    stale_last_run_minutes: int = 45


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def iso_time(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def load_settings(defaults_path: Path, config_path: Path | None) -> Settings:
    values: dict[str, object] = {}
    for path, required in ((defaults_path, True), (config_path, False)):
        if path is None or not path.exists():
            if required:
                raise UsageError(f"defaults file is missing: {path}")
            continue
        try:
            parsed = tomllib.loads(path.read_text(encoding="utf-8"))
        except (OSError, tomllib.TOMLDecodeError) as error:
            raise UsageError(f"cannot read configuration {path}: {error}") from error
        values.update(parsed)
    allowed = set(Settings.__dataclass_fields__)
    unknown = sorted(set(values) - allowed)
    if unknown:
        raise UsageError(f"unknown configuration key(s): {', '.join(unknown)}")
    try:
        settings = Settings(**values)
    except TypeError as error:
        raise UsageError(f"invalid configuration: {error}") from error
    if any(not isinstance(value, int) or value <= 0 for value in settings.__dict__.values()):
        raise UsageError("configuration thresholds must be positive integers")
    return settings


READ_ONLY_GIT = frozenset({"worktree", "log", "rev-parse", "status", "show", "merge-base", "cherry"})
SKIP_DIRECTORY_PREFIXES = (
    "playwright-transform-cache",
    "tsx-",
    "npm-",
    "yarn-",
    ".npm",
    "v8-compile-cache",
    "jiti-",
)


def run_command(repo: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
    if not args or args[0] not in READ_ONLY_GIT:
        raise RuntimeError(f"refusing git command that is not a read-only inspection: {args}")
    env = os.environ.copy()
    env["GIT_OPTIONAL_LOCKS"] = "0"
    return subprocess.run(
        ["git", *args], cwd=repo, text=True, capture_output=True, check=False, env=env
    )


def git_output(repo: Path, args: list[str]) -> tuple[str | None, str | None]:
    try:
        result = run_command(repo, args)
    except (OSError, RuntimeError) as error:
        return None, str(error)
    if result.returncode != 0:
        return None, (result.stderr or result.stdout or f"exit {result.returncode}").strip()
    return result.stdout.strip(), None


def list_processes() -> list[tuple[int, int, str]]:
    result = subprocess.run(
        ["ps", "-u", str(os.getuid()), "-o", "pid=,etimes=,args="], text=True, capture_output=True, check=False
    )
    if result.returncode != 0:
        raise RuntimeError((result.stderr or "cannot read process table").strip())
    found: list[tuple[int, int, str]] = []
    for line in result.stdout.splitlines():
        fields = line.strip().split(maxsplit=2)
        if len(fields) == 3 and fields[0].isdigit() and fields[1].isdigit():
            found.append((int(fields[0]), int(fields[1]), fields[2]))
    return found


INTERPRETER_VALUE_OPTIONS = frozenset({"-c", "-m", "-W", "-X", "--check-hash-based-pycs"})


def is_stall_check_invocation(command: str) -> bool:
    """True when this process is the stall_check command, not a later argument.

    Interpreter flags such as ``python -u stall_check.py`` are skipped before
    the script argument.  ``-c`` / ``-m`` are not this command.
    """
    fields = command.split()
    if not fields:
        return False
    argv0 = Path(fields[0]).name
    if argv0 == "stall_check.py":
        return True
    if not (argv0 == "python" or argv0.startswith("python")):
        return False
    index = 1
    while index < len(fields):
        argument = fields[index]
        if argument == "--":
            index += 1
            break
        if argument == "-" or not argument.startswith("-"):
            break
        name = argument.split("=", 1)[0]
        if name in {"-c", "-m"}:
            return False
        if name in INTERPRETER_VALUE_OPTIONS and "=" not in argument:
            index += 2
            continue
        index += 1
    return index < len(fields) and Path(fields[index]).name == "stall_check.py"


def process_problems(
    processes: Iterable[tuple[int, int, str]],
    settings: Settings,
    self_pids: set[int] | None = None,
) -> list[str]:
    minimum = settings.long_process_minutes * 60
    ignored = self_pids if self_pids is not None else {os.getpid(), os.getppid()}
    problems: list[str] = []
    for pid, elapsed, command in processes:
        if pid in ignored or is_stall_check_invocation(command):
            continue
        lowered = command.lower()
        if elapsed > minimum and any(marker in lowered for marker in PROCESS_MARKERS):
            problems.append(f"process {pid} has run for {elapsed // 60} minutes: {command}")
    return problems


def read_pid(path: Path) -> int | None:
    try:
        match = PID_RE.match(path.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return None
    return int(match.group(1)) if match else None


def skipped_directory(name: str) -> bool:
    lowered = name.lower()
    return lowered in {"node_modules", ".git"} or lowered.startswith(SKIP_DIRECTORY_PREFIXES)


def is_runtime_candidate(name: str) -> bool:
    lowered = name.lower()
    if lowered.endswith(".pid"):
        return True
    if "land-verify" in lowered or "land_and_verify" in lowered:
        return True
    if "playwright" in lowered and "config" in lowered and lowered.endswith((".ts", ".js", ".mjs", ".cjs", ".mts", ".cts", ".json")):
        return True
    return lowered.endswith(".lock") and any(
        token in lowered for token in ("land-verify", "land_and_verify", "playwright", "e2e")
    )


def candidate_runtime_files(roots: Iterable[Path]) -> Iterable[Path]:
    for root in roots:
        if not root.is_dir():
            continue
        for current, directories, names in os.walk(root):
            directories[:] = [name for name in directories if not skipped_directory(name)]
            for name in names:
                if is_runtime_candidate(name):
                    yield Path(current) / name


def runtime_file_problems(
    roots: Iterable[Path], processes: Iterable[tuple[int, int, str]], now: datetime, settings: Settings
) -> list[str]:
    live = {pid for pid, _, _ in processes}
    age_limit = settings.long_process_minutes * 60
    problems: list[str] = []
    for path in candidate_runtime_files(roots):
        try:
            age = now.timestamp() - path.stat().st_mtime
        except OSError:
            continue
        pid = read_pid(path) if path.name.lower().endswith(".pid") else None
        if pid is not None and pid not in live:
            problems.append(f"stale pid file {path}: process {pid} is not running")
        elif age > age_limit:
            problems.append(f"stale runtime file {path} is {int(age // 60)} minutes old")
    return problems


def has_in_progress_task(worktree: Path) -> tuple[bool | None, str | None]:
    task_dir = worktree / "docs" / "tasks"
    if not task_dir.is_dir():
        return False, None
    found = False
    for path in task_dir.glob("*.md"):
        try:
            if TASK_STATUS_RE.search(path.read_text(encoding="utf-8")):
                found = True
        except OSError as error:
            return None, f"cannot read task file {path}: {error}"
    return found, None


def has_unique_patches(worktree: Path) -> tuple[bool | None, str | None]:
    try:
        result = run_command(worktree, ["cherry", "origin/master", "HEAD"])
    except (OSError, RuntimeError) as error:
        return None, str(error)
    if result.returncode != 0:
        return None, (result.stderr or result.stdout or f"exit {result.returncode}").strip()
    return any(line.startswith("+") for line in result.stdout.splitlines()), None


def latest_activity(worktree: Path) -> tuple[float | None, str | None]:
    timestamp, error = git_output(worktree, ["log", "-1", "--format=%ct"])
    if error or timestamp is None or not timestamp.isdigit():
        return None, error or "invalid timestamp"
    latest = float(int(timestamp))
    status, status_error = git_output(worktree, ["status", "--porcelain", "--untracked-files=all"])
    if status_error:
        return None, status_error
    for line in (status or "").splitlines():
        if len(line) < 4:
            continue
        name = line[3:].split(" -> ", 1)[-1].strip()
        if name.startswith('"') and name.endswith('"'):
            name = name[1:-1]
        path = worktree / name
        try:
            latest = max(latest, path.stat().st_mtime)
        except OSError:
            continue
    return latest, None


def is_ancestor(repo: Path, maybe_ancestor: str, maybe_descendant: str) -> tuple[bool | None, str | None]:
    try:
        result = run_command(repo, ["merge-base", "--is-ancestor", maybe_ancestor, maybe_descendant])
    except (OSError, RuntimeError) as error:
        return None, str(error)
    if result.returncode == 0:
        return True, None
    if result.returncode == 1:
        return False, None
    return None, (result.stderr or result.stdout or f"exit {result.returncode}").strip()


def worktree_problems(repo: Path, now: datetime, settings: Settings) -> list[str]:
    output, error = git_output(repo, ["worktree", "list", "--porcelain"])
    if error:
        return [f"cannot list git worktrees: {error}"]
    worktrees = [Path(line[9:]) for line in (output or "").splitlines() if line.startswith("worktree ")]
    problems: list[str] = []
    threshold = settings.worktree_inactive_hours * 3600
    for worktree in worktrees:
        in_progress, task_error = has_in_progress_task(worktree)
        if task_error:
            problems.append(f"cannot evaluate tasks in worktree {worktree}: {task_error}")
            continue
        if not in_progress:
            continue
        landed, land_error = is_ancestor(worktree, "HEAD", "origin/master")
        unique, unique_error = has_unique_patches(worktree)
        if land_error:
            problems.append(f"cannot compare in-progress worktree {worktree} to origin/master: {land_error}")
            continue
        if unique_error:
            problems.append(f"cannot cherry-pick compare in-progress worktree {worktree}: {unique_error}")
            continue
        if landed or not unique:
            status, status_error = git_output(worktree, ["status", "--porcelain", "--untracked-files=all"])
            if status_error:
                problems.append(f"cannot read status for in-progress worktree {worktree}: {status_error}")
                continue
            if not status:
                continue
        latest, activity_error = latest_activity(worktree)
        if activity_error or latest is None:
            problems.append(f"cannot determine latest activity for in-progress worktree {worktree}: {activity_error or 'invalid timestamp'}")
            continue
        age = now.timestamp() - latest
        if age > threshold:
            problems.append(
                f"in-progress worktree {worktree} has no commit for {int(age // 3600)} hours"
            )
    return problems


def repo_problems(repo: Path, now: datetime, settings: Settings) -> list[str]:
    if not repo.is_dir():
        return [f"repository path does not exist: {repo}"]
    problems: list[str] = []
    master, master_error = git_output(repo, ["rev-parse", "--verify", "master"])
    remote, remote_error = git_output(repo, ["rev-parse", "--verify", "origin/master"])
    if master_error:
        problems.append(f"cannot read master ref: {master_error}")
    if remote_error:
        problems.append(f"cannot read origin/master ref: {remote_error}")
    if master and remote and master != remote:
        problems.append("existing master differs from existing origin/master")
    fetch_head = repo / ".git" / "FETCH_HEAD"
    try:
        age = now.timestamp() - fetch_head.stat().st_mtime
        if age > settings.fetch_max_age_hours * 3600:
            problems.append(f"FETCH_HEAD is {int(age // 3600)} hours old")
    except OSError:
        problems.append(f"FETCH_HEAD is missing or unreadable: {fetch_head}")
    problems.extend(worktree_problems(repo, now, settings))
    return problems


def last_run_timing_problem(last_run: datetime, now: datetime, settings: Settings, *, previous: bool) -> str | None:
    delta = (now - last_run).total_seconds()
    if delta < -FUTURE_LAST_RUN_MINUTES * 60:
        label = "previous last_run" if previous else "last_run"
        return f"{label} is in the future: {iso_time(last_run)}"
    if delta > settings.stale_last_run_minutes * 60:
        if previous:
            return (
                f"previous last_run was {iso_time(last_run)} "
                f"({int(delta // 60)} minutes ago); the cron may have been down"
            )
        return f"last_run is stale: {iso_time(last_run)}"
    return None


def previous_status_problem(alert_dir: Path, now: datetime, settings: Settings) -> str | None:
    path = alert_dir / "status.json"
    if not path.is_file():
        return None
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        return f"previous status.json cannot be read: {error}"
    previous = parse_time(status.get("last_run")) if isinstance(status, dict) else None
    if previous is None:
        return "previous status.json has an invalid last_run"
    return last_run_timing_problem(previous, now, settings, previous=True)


def free_space_problems(home: Path, temp: Path, settings: Settings, disk_usage: Callable[[str], object] = shutil.disk_usage) -> list[str]:
    problems: list[str] = []
    for label, path in (("home", home), ("/tmp", temp)):
        try:
            free = disk_usage(str(path)).free // (1024 * 1024)
        except OSError as error:
            problems.append(f"cannot determine free disk space for {label}: {error}")
            continue
        if free < settings.min_free_mib:
            problems.append(f"free disk space on {label} is {free} MiB (minimum {settings.min_free_mib} MiB)")
    return problems


def evaluate(
    repo: Path,
    alert_dir: Path,
    home: Path,
    now: datetime,
    settings: Settings,
    processes: Iterable[tuple[int, int, str]] | None = None,
    disk_usage: Callable[[str], object] = shutil.disk_usage,
    runtime_roots: Iterable[Path] | None = None,
    temp_path: Path = Path("/tmp"),
) -> list[str]:
    problems: list[str] = []
    try:
        prior = previous_status_problem(alert_dir, now, settings)
        if prior:
            problems.append(prior)
        listed = list(list_processes() if processes is None else processes)
        problems.extend(process_problems(listed, settings))
        roots = runtime_roots if runtime_roots is not None else [temp_path, home / "land-verify"]
        problems.extend(runtime_file_problems(roots, listed, now, settings))
        problems.extend(repo_problems(repo, now, settings))
        problems.extend(free_space_problems(home, temp_path, settings, disk_usage))
    except Exception as error:  # A failed observation must be visible to the reader.
        problems.append(f"cannot evaluate stall checks: {error}")
    return problems


def write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, raw = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    tmp = Path(raw)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except Exception:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def write_result(alert_dir: Path, now: datetime, problems: list[str]) -> None:
    alert_dir.mkdir(parents=True, exist_ok=True)
    timestamp = iso_time(now)
    status = {"ok": not problems, "problems": problems, "last_run": timestamp}
    write_text_atomic(alert_dir / "status.json", json.dumps(status, separators=(",", ":")) + "\n")
    current = alert_dir / "current.txt"
    if problems:
        text = "Bobiverse stall check problems at " + timestamp + ":\n\n" + "\n".join(f"- {item}" for item in problems) + "\n"
        write_text_atomic(alert_dir / f"stall-{now.strftime('%Y%m%dT%H%M%SZ')}.txt", text)
        write_text_atomic(current, text)
    else:
        write_text_atomic(current, f"healthy {timestamp}\n")


def read_status(alert_dir: Path, now: datetime, settings: Settings) -> list[str]:
    path = alert_dir / "status.json"
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return [f"status.json is missing: {path}"]
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        return [f"status.json cannot be read: {error}"]
    if not isinstance(status, dict):
        return ["status.json is not an object"]
    problems = list(status.get("problems", [])) if isinstance(status.get("problems"), list) else ["status.json has invalid problems"]
    if status.get("ok") is not True:
        problems.insert(0, "status.json reports a problem")
    last_run = parse_time(status.get("last_run"))
    if last_run is None:
        problems.append("status.json has an invalid last_run")
    else:
        timing = last_run_timing_problem(last_run, now, settings, previous=False)
        if timing:
            problems.append(timing)
    return problems


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description=__doc__)
    result.add_argument("--config", type=Path, help="local TOML override")
    result.add_argument("--defaults", type=Path, default=DEFAULTS, help="committed defaults TOML")
    result.add_argument("--alert-dir", type=Path, default=Path.home() / "bobiverse-alerts")
    result.add_argument("--repo", type=Path, default=Path.home() / "src" / "bobiverse")
    result.add_argument("--read-status", action="store_true", help="only read status.json")
    result.add_argument("--dry-run", action="store_true", help="evaluate and print without writing")
    return result


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    config = args.config if args.config is not None else Path.home() / ".config" / "bobiverse" / "stall-check.toml"
    try:
        settings = load_settings(args.defaults, config)
    except UsageError as error:
        print(f"stall_check: {error}", file=sys.stderr)
        return 2
    now = utc_now()
    if args.read_status:
        problems = read_status(args.alert_dir, now, settings)
    else:
        problems = evaluate(args.repo, args.alert_dir, Path.home(), now, settings)
        if args.dry_run:
            print(json.dumps({"ok": not problems, "problems": problems, "last_run": iso_time(now)}))
        if not args.dry_run:
            try:
                write_result(args.alert_dir, now, problems)
            except OSError as error:
                print(f"stall_check: cannot write status: {error}", file=sys.stderr)
                return 2
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
