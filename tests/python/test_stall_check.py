from __future__ import annotations

import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import stall_check as stall


def git(repo: Path, *args: str, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    values = os.environ.copy()
    values.update({"GIT_AUTHOR_NAME": "Test", "GIT_AUTHOR_EMAIL": "test@example.com", "GIT_COMMITTER_NAME": "Test", "GIT_COMMITTER_EMAIL": "test@example.com"})
    if env:
        values.update(env)
    return subprocess.run(["git", *args], cwd=repo, check=True, text=True, capture_output=True, env=values)


def clone_repo(root: Path) -> Path:
    bare = root / "origin.git"
    subprocess.run(["git", "init", "--bare", "-q", str(bare)], check=True)
    seed = root / "seed"
    git_result = subprocess.run(["git", "clone", "-q", str(bare), str(seed)], check=True, text=True, capture_output=True)
    del git_result
    git(seed, "checkout", "-q", "-b", "master")
    (seed / "README").write_text("base\n", encoding="utf-8")
    (seed / "docs" / "tasks").mkdir(parents=True)
    git(seed, "add", ".")
    git(seed, "commit", "-q", "-m", "base")
    git(seed, "push", "-q", "-u", "origin", "master")
    repo = root / "repo"
    subprocess.run(["git", "clone", "-q", str(bare), str(repo)], check=True)
    (repo / ".git" / "FETCH_HEAD").write_text("local\n", encoding="utf-8")
    return repo


class StallCheckTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.repo = clone_repo(self.root)
        self.alerts = self.root / "alerts"
        self.home = self.root / "home"
        self.home.mkdir()
        self.now = datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc)
        self.settings = stall.Settings()

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def disk_ok(self, _: str) -> SimpleNamespace:
        return SimpleNamespace(free=10 * 1024 * 1024 * 1024)

    def test_healthy_result_writes_status_without_stall_file(self) -> None:
        stall.write_result(self.alerts, self.now, [])
        status = json.loads((self.alerts / "status.json").read_text(encoding="utf-8"))
        self.assertEqual(status, {"ok": True, "problems": [], "last_run": "2026-11-29T12:00:00Z"})
        self.assertEqual(list(self.alerts.glob("stall-*.txt")), [])
        self.assertIn("healthy", (self.alerts / "current.txt").read_text(encoding="utf-8"))

    def test_dry_run_prints_without_writing(self) -> None:
        defaults = ROOT / "scripts" / "stall_check.defaults.toml"
        arguments = [
            "--defaults", str(defaults), "--config", str(self.root / "missing.toml"),
            "--alert-dir", str(self.alerts), "--repo", str(self.repo), "--dry-run",
        ]
        with (
            unittest.mock.patch.object(stall, "utc_now", return_value=self.now),
            unittest.mock.patch.object(stall, "evaluate", return_value=[]),
            contextlib.redirect_stdout(io.StringIO()) as output,
        ):
            code = stall.main(arguments)
        self.assertEqual(code, 0)
        self.assertIn('"ok": true', output.getvalue())
        self.assertFalse(self.alerts.exists())

    def test_long_process_is_reported(self) -> None:
        problems = stall.process_problems([(42, 121 * 60, "codex exec -m gpt-5.6-terra")], self.settings)
        self.assertIn("process 42 has run for 121 minutes", problems[0])

    def test_stale_pid_file_is_reported(self) -> None:
        runtime = self.root / "runtime"
        runtime.mkdir()
        pid = runtime / "worker.pid"
        pid.write_text("12345\n", encoding="utf-8")
        problems = stall.runtime_file_problems([runtime], [], self.now, self.settings)
        self.assertIn("process 12345 is not running", problems[0])

    def test_diverged_refs_are_reported_without_a_refresher(self) -> None:
        (self.repo / "changed").write_text("x\n", encoding="utf-8")
        git(self.repo, "add", "changed")
        git(self.repo, "commit", "-q", "-m", "local")
        calls: list[list[str]] = []
        original = stall.run_command

        def recording(repo: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
            calls.append(args)
            return original(repo, args)

        with unittest.mock.patch.object(stall, "run_command", side_effect=recording):
            problems = stall.repo_problems(self.repo, self.now, self.settings)
        self.assertIn("existing master differs from existing origin/master", problems)
        self.assertFalse(any(args and args[0] == "fetch" for args in calls))

    def test_stale_fetch_head_is_reported(self) -> None:
        fetch_head = self.repo / ".git" / "FETCH_HEAD"
        old = (self.now - timedelta(hours=9)).timestamp()
        os.utime(fetch_head, (old, old))
        problems = stall.repo_problems(self.repo, self.now, self.settings)
        self.assertTrue(any("FETCH_HEAD is 9 hours old" in problem for problem in problems))

    def test_in_progress_stale_worktree_but_not_recent_one(self) -> None:
        task = self.repo / "docs" / "tasks" / "task.md"
        task.parent.mkdir(parents=True, exist_ok=True)
        task.write_text("# Task\n\nStatus: In progress\n", encoding="utf-8")
        git(self.repo, "add", "docs")
        old_date = "2026-11-28T00:00:00 +0000"
        git(self.repo, "commit", "-q", "-m", "old", env={"GIT_AUTHOR_DATE": old_date, "GIT_COMMITTER_DATE": old_date})
        stale = stall.worktree_problems(self.repo, self.now, self.settings)
        self.assertTrue(any("no commit" in problem for problem in stale))
        git(self.repo, "commit", "--allow-empty", "-q", "-m", "recent", env={"GIT_AUTHOR_DATE": "2026-11-29T11:59:00 +0000", "GIT_COMMITTER_DATE": "2026-11-29T11:59:00 +0000"})
        self.assertEqual(stall.worktree_problems(self.repo, self.now, self.settings), [])

    def test_low_disk_is_reported(self) -> None:
        tiny = lambda _: SimpleNamespace(free=100 * 1024 * 1024)
        problems = stall.free_space_problems(self.home, self.root, self.settings, tiny)
        self.assertEqual(len(problems), 2)
        self.assertIn("100 MiB", problems[0])

    def test_previous_stale_status_is_reported(self) -> None:
        self.alerts.mkdir()
        (self.alerts / "status.json").write_text('{"ok":true,"problems":[],"last_run":"2026-11-29T11:00:00Z"}\n', encoding="utf-8")
        problem = stall.previous_status_problem(self.alerts, self.now, self.settings)
        self.assertIn("previous last_run was 2026-11-29T11:00:00Z (60 minutes ago)", problem or "")

    def test_read_status_flags_missing_and_stale(self) -> None:
        self.assertTrue(stall.read_status(self.alerts, self.now, self.settings)[0].startswith("status.json is missing"))
        self.alerts.mkdir()
        (self.alerts / "status.json").write_text('{"ok":true,"problems":[],"last_run":"2026-11-29T11:00:00Z"}', encoding="utf-8")
        self.assertTrue(any("last_run is stale" in item for item in stall.read_status(self.alerts, self.now, self.settings)))

    def test_missing_repo_is_problem_not_pass(self) -> None:
        problems = stall.evaluate(self.root / "missing", self.alerts, self.home, self.now, self.settings, processes=[], disk_usage=self.disk_ok, runtime_roots=[])
        self.assertTrue(any("repository path does not exist" in problem for problem in problems))

    def test_override_changes_threshold(self) -> None:
        defaults = self.root / "defaults.toml"
        override = self.root / "override.toml"
        defaults.write_text("long_process_minutes = 120\nworktree_inactive_hours = 8\nfetch_max_age_hours = 8\nmin_free_mib = 1024\nstale_last_run_minutes = 45\n", encoding="utf-8")
        override.write_text("long_process_minutes = 5\n", encoding="utf-8")
        settings = stall.load_settings(defaults, override)
        self.assertTrue(stall.process_problems([(3, 6 * 60, "codex exec -m gpt-5.6-terra")], settings))

    def test_source_has_no_mutating_git_or_process_termination(self) -> None:
        source = (ROOT / "scripts" / "stall_check.py").read_text(encoding="utf-8").lower()
        for forbidden in ("git " + "fetch", "pkill", "killpg", "sigkill", "os.kill"):
            self.assertNotIn(forbidden, source)

    def test_run_command_refuses_fetch(self) -> None:
        with self.assertRaises(RuntimeError):
            stall.run_command(self.repo, ["fetch", "origin"])

    def test_status_write_is_atomic(self) -> None:
        stall.write_result(self.alerts, self.now, ["first"])
        original_status = (self.alerts / "status.json").read_text(encoding="utf-8")
        original_current = (self.alerts / "current.txt").read_text(encoding="utf-8")
        stall_path = self.alerts / "stall-20261129T120000Z.txt"
        original_stall = stall_path.read_text(encoding="utf-8")
        later = self.now + timedelta(minutes=1)

        def boom(src: str | Path, dst: str | Path) -> None:
            raise OSError("replace failed")

        with self.assertRaises(OSError):
            with unittest.mock.patch.object(stall.os, "replace", side_effect=boom):
                stall.write_result(self.alerts, later, ["broken"])
        self.assertEqual((self.alerts / "status.json").read_text(encoding="utf-8"), original_status)
        self.assertEqual((self.alerts / "current.txt").read_text(encoding="utf-8"), original_current)
        self.assertEqual(stall_path.read_text(encoding="utf-8"), original_stall)
        self.assertFalse((self.alerts / "stall-20261129T120100Z.txt").exists())
        self.assertEqual(list(self.alerts.glob(".*.tmp")), [])

    def test_future_last_run_is_a_problem(self) -> None:
        self.alerts.mkdir()
        (self.alerts / "status.json").write_text(
            '{"ok":true,"problems":[],"last_run":"2026-11-29T12:10:00Z"}\n',
            encoding="utf-8",
        )
        previous = stall.previous_status_problem(self.alerts, self.now, self.settings)
        self.assertIn("previous last_run is in the future: 2026-11-29T12:10:00Z", previous or "")
        self.assertTrue(
            any(
                "last_run is in the future: 2026-11-29T12:10:00Z" in item
                for item in stall.read_status(self.alerts, self.now, self.settings)
            )
        )

    def test_read_status_flags_invalid_utf8(self) -> None:
        self.alerts.mkdir()
        (self.alerts / "status.json").write_bytes(b"\xff\xfe not utf-8")
        defaults = ROOT / "scripts" / "stall_check.defaults.toml"
        arguments = [
            "--defaults", str(defaults), "--config", str(self.root / "missing.toml"),
            "--alert-dir", str(self.alerts), "--read-status",
        ]
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = stall.main(arguments)
        self.assertEqual(code, 1)
        self.assertIn("cannot be read", err.getvalue())

    def test_prompt_mentioning_stall_check_is_not_filtered(self) -> None:
        command = "codex exec -m gpt-5.6-terra Implement BOB stall_check.py and add tests"
        problems = stall.process_problems([(99, 121 * 60, command)], self.settings, self_pids={1, 2})
        self.assertTrue(any("process 99" in problem for problem in problems), problems)
        self_cmd = "/home/grok-developer/src/bobiverse/.venv/bin/python /home/grok-developer/src/bobiverse/scripts/stall_check.py"
        self.assertEqual(
            stall.process_problems([(7, 121 * 60, self_cmd)], self.settings, self_pids={1, 2}),
            [],
        )
        flagged = "/home/grok-developer/src/bobiverse/.venv/bin/python -u /home/grok-developer/src/bobiverse/scripts/stall_check.py --dry-run"
        self.assertEqual(
            stall.process_problems([(8, 121 * 60, flagged)], self.settings, self_pids={1, 2}),
            [],
        )
        self.assertEqual(
            stall.process_problems([(1, 121 * 60, "codex exec hung job")], self.settings, self_pids={1, 2}),
            [],
        )

    def test_corrupt_previous_status_still_publishes(self) -> None:
        self.alerts.mkdir()
        (self.alerts / "status.json").write_bytes(b"\xff\xfe not utf-8")
        problems = stall.evaluate(
            self.repo,
            self.alerts,
            self.home,
            self.now,
            self.settings,
            processes=[],
            disk_usage=self.disk_ok,
            runtime_roots=[],
        )
        self.assertTrue(any("previous status.json cannot be read" in item for item in problems), problems)
        stall.write_result(self.alerts, self.now, problems)
        status = json.loads((self.alerts / "status.json").read_text(encoding="utf-8"))
        self.assertEqual(status["last_run"], "2026-11-29T12:00:00Z")
        self.assertFalse(status["ok"])

    def test_codex_app_server_is_not_a_stalled_job(self) -> None:
        long = 121 * 60
        self.assertEqual(
            stall.process_problems([(1, long, "codex app-server --listen stdio://")], self.settings),
            [],
        )
        problems = stall.process_problems([(2, long, "codex exec -m gpt-5.6-terra")], self.settings)
        self.assertTrue(problems)

    def test_in_progress_task_already_on_origin_master_is_flagged_when_commits_are_unique(self) -> None:
        task = self.repo / "docs" / "tasks" / "shared.md"
        task.parent.mkdir(parents=True, exist_ok=True)
        task.write_text("# Shared\n\nStatus: In progress\n", encoding="utf-8")
        git(self.repo, "add", "docs")
        git(self.repo, "commit", "-q", "-m", "shared task")
        git(self.repo, "push", "-q", "origin", "master")
        (self.repo / "extra").write_text("unique\n", encoding="utf-8")
        git(self.repo, "add", "extra")
        old_date = "2026-11-28T00:00:00 +0000"
        git(self.repo, "commit", "-q", "-m", "unique old", env={"GIT_AUTHOR_DATE": old_date, "GIT_COMMITTER_DATE": old_date})
        problems = stall.worktree_problems(self.repo, self.now, self.settings)
        self.assertTrue(any("no commit" in problem for problem in problems), problems)

    def test_in_progress_worktree_already_contained_in_origin_master_is_ignored(self) -> None:
        task = self.repo / "docs" / "tasks" / "task.md"
        task.parent.mkdir(parents=True, exist_ok=True)
        task.write_text("# Task\n\nStatus: In progress\n", encoding="utf-8")
        git(self.repo, "add", "docs")
        old_date = "2026-11-28T00:00:00 +0000"
        git(self.repo, "commit", "-q", "-m", "old task", env={"GIT_AUTHOR_DATE": old_date, "GIT_COMMITTER_DATE": old_date})
        git(self.repo, "push", "-q", "origin", "master")
        self.assertEqual(stall.worktree_problems(self.repo, self.now, self.settings), [])

    def test_landed_but_dirty_worktree_idle_more_than_eight_hours_alerts(self) -> None:
        task = self.repo / "docs" / "tasks" / "task.md"
        task.parent.mkdir(parents=True, exist_ok=True)
        task.write_text("# Task\n\nStatus: In progress\n", encoding="utf-8")
        git(self.repo, "add", "docs")
        old_date = "2026-11-28T00:00:00 +0000"
        git(self.repo, "commit", "-q", "-m", "old task", env={"GIT_AUTHOR_DATE": old_date, "GIT_COMMITTER_DATE": old_date})
        git(self.repo, "push", "-q", "origin", "master")
        dirty = self.repo / "scratch" / "notes.txt"
        dirty.parent.mkdir()
        dirty.write_text("local\n", encoding="utf-8")
        old = (self.now - timedelta(hours=9)).timestamp()
        os.utime(dirty, (old, old))
        problems = stall.worktree_problems(self.repo, self.now, self.settings)
        self.assertTrue(any("no commit" in problem for problem in problems), problems)

    def test_unreadable_task_file_is_unevaluable_problem(self) -> None:
        task = self.repo / "docs" / "tasks" / "task.md"
        task.parent.mkdir(parents=True, exist_ok=True)
        task.write_text("# Task\n\nStatus: In progress\n", encoding="utf-8")
        original = Path.read_text

        def guarded(self, *args, **kwargs):
            if self.name == "task.md":
                raise OSError("permission denied")
            return original(self, *args, **kwargs)

        with unittest.mock.patch.object(Path, "read_text", guarded):
            problems = stall.worktree_problems(self.repo, self.now, self.settings)
        self.assertTrue(
            any(
                "cannot evaluate tasks in worktree" in problem and "permission denied" in problem
                for problem in problems
            ),
            problems,
        )

    def test_runtime_files_ignore_caches_but_flag_leftover_configs(self) -> None:
        runtime = self.root / "runtime"
        cache = runtime / "playwright-transform-cache-1002" / "a1"
        cache.mkdir(parents=True)
        cached = cache / "playwrightalt4211config.js"
        leftover = runtime / "playwright-land.config.ts"
        generic_lock = runtime / "uv-abc.lock"
        hashed = runtime / "17955-e2e6440c681a1e404af3cd4c838763c5a4c9a81f"
        for path, text in (
            (cached, "cache\n"),
            (leftover, "config\n"),
            (generic_lock, "lock\n"),
            (hashed, "hash\n"),
        ):
            path.write_text(text, encoding="utf-8")
        old = (self.now - timedelta(hours=3)).timestamp()
        for path in (cached, leftover, generic_lock, hashed):
            os.utime(path, (old, old))
        problems = stall.runtime_file_problems([runtime], [], self.now, self.settings)
        joined = "\n".join(problems)
        self.assertTrue(any("playwright-land.config.ts" in problem for problem in problems), joined)
        self.assertFalse(any("playwright-transform-cache" in problem for problem in problems), joined)
        self.assertFalse(any("uv-abc.lock" in problem for problem in problems), joined)
        self.assertFalse(any("e2e6440c681a" in problem for problem in problems), joined)


if __name__ == "__main__":
    unittest.main()
