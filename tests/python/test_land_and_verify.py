from __future__ import annotations

import contextlib
import io
import os
import signal
import subprocess
import sys
import time
import tempfile
import unittest
import unittest.mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import land_and_verify as land


def git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env.update(GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.com",
               GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.com")
    return subprocess.run(["git", *args], cwd=repo, text=True, capture_output=True,
                          check=check, env=env)


def sha(repo: Path, ref: str = "HEAD") -> str:
    return git(repo, "rev-parse", ref).stdout.strip()


class LandAndVerifyTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.origin = self.root / "origin.git"
        git(self.root, "init", "--bare", "-q", str(self.origin))
        seed = self.root / "seed"
        git(self.root, "init", "-q", "-b", "master", str(seed))
        git(seed, "config", "user.name", "Test")
        git(seed, "config", "user.email", "test@example.com")
        (seed / "README").write_text("base\n", encoding="utf-8")
        (seed / "protected.txt").write_text("base\n", encoding="utf-8")
        git(seed, "add", ".")
        git(seed, "commit", "-qm", "base")
        git(seed, "remote", "add", "origin", str(self.origin))
        git(seed, "push", "-q", "-u", "origin", "master")
        self.repo = self.root / "repo"
        git(self.root, "clone", "-q", str(self.origin), str(self.repo))
        git(self.repo, "config", "user.name", "Test")
        git(self.repo, "config", "user.email", "test@example.com")
        git(self.repo, "switch", "-qc", "review")
        (self.repo / "feature.txt").write_text("feature\n", encoding="utf-8")
        git(self.repo, "add", ".")
        git(self.repo, "commit", "-qm", "feature")
        git(self.repo, "push", "-q", "-u", "origin", "review")
        git(self.repo, "switch", "-q", "master")

    def tearDown(self) -> None:
        self.temp.cleanup()

    def invoke(self, *extra: str) -> tuple[int, str, Path]:
        out = self.root / f"out-{len(list(self.root.glob('out-*')))}"
        args = ["--branch", "review", "--repo", str(self.repo), "--out", str(out), *extra]
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=True), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            rc = land.main(args)
        return rc, (out / "summary.txt").read_text(encoding="utf-8"), out

    def test_full_prefix_check_runs_after_unit_tests(self) -> None:
        names = [name for name, _ in land.FAST_CHECKS]
        self.assertIn("animation-prefix-full", names)
        self.assertEqual(names.index("animation-prefix-full"), names.index("test") + 1)
        command = dict(land.FAST_CHECKS)["animation-prefix-full"]
        self.assertEqual(command, ["npm", "run", "test:animation-prefix-full"])

    def test_preconditions_success_on_clean_clone(self) -> None:
        args = land.parse_args(["--branch", "review", "--repo", str(self.repo), "--out", str(self.root / "out-preconditions"), "--dry-run"])
        landing, passed = land.land(args)
        self.assertTrue(passed)
        self.assertEqual(landing.pre_branch, sha(self.repo, "review"))

    def test_refuses_modified_tree(self) -> None:
        (self.repo / "README").write_text("dirty\n", encoding="utf-8")
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("dirty", summary)

    def test_refuses_unexpected_untracked_tree(self) -> None:
        (self.repo / "surprise").write_text("x", encoding="utf-8")
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("result=FAIL", summary)

    def test_default_ignores_stepper_shots(self) -> None:
        (self.repo / "stepper-shots").mkdir()
        (self.repo / "stepper-shots" / "shot.png").write_bytes(b"x")
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 0)
        self.assertIn("result=PASS", summary)

    def test_expect_head_mismatch_refused(self) -> None:
        rc, summary, _ = self.invoke("--expect-head", "deadbeef", "--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("expect-head mismatch", summary)

    def test_normal_no_ff_landing_has_tree_same(self) -> None:
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 0)
        self.assertIn("TREE_SAME=PASS", summary)
        self.assertEqual(sha(self.repo, "master"), sha(self.repo, "origin/master"))
        self.assertEqual(git(self.repo, "rev-list", "--parents", "-n", "1", "master").stdout.count(" "), 2)

    def test_push_argv_has_no_history_rewrite_option(self) -> None:
        seen: list[list[str]] = []
        original = land.run_git
        def record(repo: Path, args: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
            if args and args[0] == "push":
                seen.append(args)
            return original(repo, args, **kwargs)
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=True), \
                unittest.mock.patch.object(land, "run_git", side_effect=record), \
                contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(self.root / "out") , "--keep-branch"]), 0)
        self.assertEqual(seen[0], ["push", "origin", f"{sha(self.repo, 'master')}:refs/heads/master"])

    def test_refuses_origin_diverged_before_start(self) -> None:
        peer = self.root / "peer"
        git(self.root, "clone", "-q", str(self.origin), str(peer))
        git(peer, "config", "user.name", "Test")
        git(peer, "config", "user.email", "test@example.com")
        (peer / "other").write_text("x", encoding="utf-8")
        git(peer, "add", ".")
        git(peer, "commit", "-qm", "other")
        git(peer, "push", "-q")
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("not equal", summary)

    def test_refuses_origin_advance_after_local_merge(self) -> None:
        def advance(_landing: land.Landing, _e2e: bool) -> bool:
            peer = self.root / "peer"
            git(self.root, "clone", "-q", str(self.origin), str(peer))
            git(peer, "config", "user.name", "Test")
            git(peer, "config", "user.email", "test@example.com")
            (peer / "other").write_text("x", encoding="utf-8")
            git(peer, "add", ".")
            git(peer, "commit", "-qm", "other")
            git(peer, "push", "-q")
            return True
        with unittest.mock.patch.object(land, "run_fast_checks", side_effect=advance), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(self.root / "out"), "--keep-branch"])
        self.assertEqual(rc, 1)
        self.assertIn("advanced after landing", (self.root / "out" / "summary.txt").read_text())

    def test_lan_is_off_unless_requested(self) -> None:
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 0)
        self.assertIn("lan-deploy=skipped", summary)
        self.temp.cleanup()
        self.setUp()  # a separate repository is simpler than undoing the landing
        rc, summary, _ = self.invoke("--keep-branch", "--lan-deploy")
        self.assertEqual(rc, 0)
        self.assertIn("REQUEST: Piotr Sysadmin", summary)

    def test_dry_run_does_not_merge_push_or_delete(self) -> None:
        before_master, before_remote, before_branch = sha(self.repo, "master"), sha(self.repo, "origin/master"), sha(self.repo, "review")
        rc, summary, _ = self.invoke("--dry-run")
        self.assertEqual(rc, 0)
        self.assertEqual((sha(self.repo, "master"), sha(self.repo, "origin/master"), sha(self.repo, "review")), (before_master, before_remote, before_branch))
        self.assertIn("dry-run", summary)

    def test_merge_conflict_returns_to_master(self) -> None:
        git(self.repo, "switch", "-q", "review")
        (self.repo / "README").write_text("branch\n", encoding="utf-8")
        git(self.repo, "add", "README")
        git(self.repo, "commit", "-qm", "branch conflict")
        git(self.repo, "switch", "-q", "master")
        (self.repo / "README").write_text("master\n", encoding="utf-8")
        git(self.repo, "add", "README")
        git(self.repo, "commit", "-qm", "master conflict")
        git(self.repo, "push", "-q")
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 1)
        self.assertEqual(git(self.repo, "branch", "--show-current").stdout.strip(), "master")
        self.assertIn("manual conflict", summary)

    def test_protect_detects_changed_path(self) -> None:
        git(self.repo, "switch", "-q", "master")
        (self.repo / "protected.txt").write_text("master change\n", encoding="utf-8")
        git(self.repo, "add", "protected.txt")
        git(self.repo, "commit", "-qm", "protected change")
        git(self.repo, "push", "-q")
        rc, summary, _ = self.invoke("--protect", "protected.txt", "--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("protected path changed", summary)

    def test_source_omits_dangerous_commands(self) -> None:
        source = (ROOT / "scripts" / "land_and_verify.py").read_text(encoding="utf-8")
        self.assertNotIn("reset --hard", source)
        self.assertNotIn("--force", source)

    def test_tree_same_failure_is_reported(self) -> None:
        original = land.run_git
        def tree_diff(repo: Path, args: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
            if args[:3] == ["diff", "--quiet", "HEAD"]:
                return subprocess.CompletedProcess(["git", *args], 1, "", "")
            return original(repo, args, **kwargs)
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=True), \
                unittest.mock.patch.object(land, "run_git", side_effect=tree_diff), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(self.root / "out-tree"), "--keep-branch"])
        self.assertEqual(rc, 1)
        self.assertIn("TREE_SAME=FAIL", (self.root / "out-tree" / "summary.txt").read_text())

    def test_generated_e2e_configs_use_isolated_ports(self) -> None:
        main, csp = land.write_e2e_configs(self.repo, self.root / "configs")
        text = main.read_text() + csp.read_text()
        self.assertIn("4211", text)
        self.assertIn("4210", text)
        self.assertNotIn("5173", text)
        self.assertIn("workers: 2", main.read_text())
        self.assertIn("workers: 1", csp.read_text())


    def test_repo_defaults_to_main_checkout(self) -> None:
        args = land.parse_args(["--branch", "review"])
        self.assertEqual(args.repo, Path.home() / "src" / "bobiverse")

    def test_refuses_branch_equal_to_master(self) -> None:
        out = self.root / "out-same-name"
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            rc = land.main(["--branch", "master", "--repo", str(self.repo), "--out", str(out)])
        self.assertEqual(rc, 2)
        self.assertEqual(git(self.repo, "branch", "--show-current").stdout.strip(), "master")
        self.assertEqual(git(self.repo, "show-ref", "--verify", "--quiet", "refs/heads/master", check=False).returncode, 0)

    def test_refuses_invalid_and_leading_dash_refs(self) -> None:
        cases = [
            ["--branch=-review"],
            ["--branch", "bad..name"],
            ["--branch", "review", "--master=-master"],
            ["--branch", "review", "--master", "bad..master"],
            ["--branch", "review", "--remote=-origin"],
        ]
        for extra in cases:
            with self.subTest(extra=extra):
                out = self.root / f"out-bad-{'/'.join(extra)}"
                with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                    rc = land.main([*extra, "--repo", str(self.repo), "--out", str(out)])
                self.assertEqual(rc, 2)

    def test_resume_requires_checkout_on_master_before_checks(self) -> None:
        rc, summary, _ = self.invoke("--keep-branch")
        self.assertEqual(rc, 0)
        git(self.repo, "switch", "-qc", "other")
        checks = unittest.mock.Mock(return_value=True)
        out = self.root / "out-resume-wrong-branch"
        stderr = io.StringIO()
        with unittest.mock.patch.object(land, "run_fast_checks", checks), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(out), "--keep-branch"])
        self.assertEqual(rc, 1)
        combined = (out / "summary.txt").read_text(encoding="utf-8") + stderr.getvalue()
        self.assertIn("must be on master", combined)
        checks.assert_not_called()

    def test_protect_still_enforced_on_rerun(self) -> None:
        git(self.repo, "switch", "-q", "master")
        (self.repo / "protected.txt").write_text("master change\n", encoding="utf-8")
        git(self.repo, "add", "protected.txt")
        git(self.repo, "commit", "-qm", "protected change")
        git(self.repo, "push", "-q")
        rc1, summary1, _ = self.invoke("--protect", "protected.txt", "--keep-branch")
        self.assertEqual(rc1, 1)
        self.assertIn("protected path changed", summary1)
        self.assertNotEqual(git(self.repo, "merge-base", "--is-ancestor", "master", "review", check=False).returncode, 0)
        rc2, summary2, _ = self.invoke("--protect", "protected.txt", "--keep-branch")
        self.assertEqual(rc2, 1)
        self.assertIn("protected path changed", summary2)
        self.assertEqual(sha(self.repo, "master"), sha(self.repo, "origin/master"))

    def test_protect_detects_leftover_merge_commit(self) -> None:
        git(self.repo, "switch", "-q", "master")
        (self.repo / "protected.txt").write_text("master change\n", encoding="utf-8")
        git(self.repo, "add", "protected.txt")
        git(self.repo, "commit", "-qm", "protected change")
        git(self.repo, "push", "-q")
        git(self.repo, "switch", "-q", "review")
        git(self.repo, "merge", "--no-edit", "master")
        git(self.repo, "switch", "-q", "master")
        rc, summary, _ = self.invoke("--protect", "protected.txt", "--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("protected path changed", summary)
        self.assertEqual(sha(self.repo, "master"), sha(self.repo, "origin/master"))

    def test_failed_fast_checks_write_summary_and_recovery(self) -> None:
        out = self.root / "out-failed-checks"
        stderr = io.StringIO()
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=False), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(out), "--keep-branch"])
        self.assertEqual(rc, 1)
        summary = (out / "summary.txt").read_text(encoding="utf-8")
        self.assertIn("result=FAIL", summary)
        self.assertIn("reset --keep", stderr.getvalue())
        self.assertIn("origin/master", stderr.getvalue())

    def test_wrong_node_after_merge_writes_summary_and_recovery(self) -> None:
        out = self.root / "out-wrong-node"
        stderr = io.StringIO()
        with unittest.mock.patch.object(land, "run_fast_checks", side_effect=land.UsageError("Node 22.23.1 is required (found v16.0.0)")), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(out), "--keep-branch"])
        self.assertEqual(rc, 2)
        summary = (out / "summary.txt").read_text(encoding="utf-8")
        self.assertIn("result=FAIL", summary)
        self.assertIn("reset --keep", stderr.getvalue())

    def test_successful_landing_prints_no_recovery(self) -> None:
        out = self.root / "out-success-recovery"
        stdout, stderr = io.StringIO(), io.StringIO()
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=True), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(out), "--keep-branch"])
        self.assertEqual(rc, 0)
        self.assertNotIn("reset --keep", stdout.getvalue() + stderr.getvalue())

    def test_post_push_failure_has_no_pre_push_recovery(self) -> None:
        peer = self.root / "peer-review-advance"
        git(self.root, "clone", "-q", str(self.origin), str(peer))
        git(peer, "config", "user.name", "Test")
        git(peer, "config", "user.email", "test@example.com")
        git(peer, "switch", "-q", "review")
        (peer / "extra.txt").write_text("later\n", encoding="utf-8")
        git(peer, "add", ".")
        git(peer, "commit", "-qm", "later review commit")
        git(peer, "push", "-q")
        out = self.root / "out-post-push"
        stdout, stderr = io.StringIO(), io.StringIO()
        with unittest.mock.patch.object(land, "run_fast_checks", return_value=True), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            rc = land.main(["--branch", "review", "--repo", str(self.repo), "--out", str(out)])
        self.assertEqual(rc, 1)
        summary = (out / "summary.txt").read_text(encoding="utf-8")
        self.assertIn("refusing delete", summary)
        self.assertNotIn("reset --keep", stdout.getvalue() + stderr.getvalue())
        self.assertEqual(git(self.repo, "show-ref", "--verify", "--quiet", "refs/heads/review", check=False).returncode, 0)
        self.assertEqual(sha(self.repo, "master"), sha(self.repo, "origin/master"))

    def test_expect_head_mismatch_does_not_create_local_ref(self) -> None:
        git(self.repo, "branch", "-D", "review")
        self.assertNotEqual(git(self.repo, "show-ref", "--verify", "--quiet", "refs/heads/review", check=False).returncode, 0)
        rc, summary, _ = self.invoke("--expect-head", "deadbeef", "--keep-branch")
        self.assertEqual(rc, 1)
        self.assertIn("expect-head mismatch", summary)
        self.assertNotEqual(git(self.repo, "show-ref", "--verify", "--quiet", "refs/heads/review", check=False).returncode, 0)

    def test_generated_e2e_config_loads_playwright_from_outside_repo(self) -> None:
        with tempfile.TemporaryDirectory() as raw:
            out = Path(raw)
            main, csp = land.write_e2e_configs(ROOT, out)
            node = str(land.NODE_BIN / "node") if (land.NODE_BIN / "node").exists() else "node"
            for config, port in ((main, "4211"), (csp, "4210")):
                result = subprocess.run(
                    [node, "-e", "const cfg = require(process.argv[1]); process.stdout.write(cfg.webServer.url);", str(config)],
                    cwd=out, text=True, capture_output=True, check=False,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(port, result.stdout)
                self.assertNotIn("5173", result.stdout)
                text = config.read_text(encoding="utf-8")
                self.assertNotIn("5173", text)

    def advance_master(self) -> None:
        git(self.repo, "switch", "-q", "master")
        (self.repo / "master-change.txt").write_text("master\n", encoding="utf-8")
        git(self.repo, "add", ".")
        git(self.repo, "commit", "-qm", "master change")
        git(self.repo, "push", "-q", "origin", "master")

    def local_branch_exists(self, name: str) -> bool:
        return git(self.repo, "show-ref", "--verify", "--quiet", f"refs/heads/{name}", check=False).returncode == 0

    def remote_branch_exists(self, name: str) -> bool:
        return bool(git(self.repo, "ls-remote", "origin", f"refs/heads/{name}").stdout.strip())

    def test_cleanup_deletes_branch_after_master_was_merged_into_it(self) -> None:
        self.advance_master()
        reviewed = sha(self.repo, "review")
        rc, summary, _ = self.invoke("--expect-head", reviewed)
        self.assertEqual(rc, 0, summary)
        self.assertIn("branch-deletion=PASS", summary)
        self.assertIn("result=PASS", summary)
        self.assertFalse(self.local_branch_exists("review"))
        self.assertFalse(self.remote_branch_exists("review"))

    def test_cleanup_keeps_local_branch_that_gained_a_commit_during_landing(self) -> None:
        self.advance_master()
        reviewed = sha(self.repo, "review")
        original = land.run_git

        def push_then_extra_commit(repo: Path, args: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
            result = original(repo, args, **kwargs)
            if args[:1] == ["push"] and "--delete" not in args:
                tree = git(self.repo, "rev-parse", "review^{tree}").stdout.strip()
                extra = git(self.repo, "commit-tree", tree, "-p", "review", "-m", "late local commit").stdout.strip()
                git(self.repo, "update-ref", "refs/heads/review", extra)
            return result

        with unittest.mock.patch.object(land, "run_git", side_effect=push_then_extra_commit):
            rc, summary, _ = self.invoke("--expect-head", reviewed)
        self.assertEqual(rc, 0, summary)
        self.assertIn("branch-deletion=kept (local branch changed after landing)", summary)
        self.assertTrue(self.local_branch_exists("review"))
        self.assertTrue(self.remote_branch_exists("review"))
        self.assertEqual(git(self.repo, "log", "-1", "--format=%s", "review").stdout.strip(), "late local commit")

    def test_cleanup_keeps_branches_when_reviewed_head_is_not_in_master(self) -> None:
        reviewed = sha(self.repo, "review")
        original = land.run_git

        def not_ancestor(repo: Path, args: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
            if args[:2] == ["merge-base", "--is-ancestor"] and args[2] == reviewed:
                return subprocess.CompletedProcess(args, 1, "", "")
            return original(repo, args, **kwargs)

        with unittest.mock.patch.object(land, "run_git", side_effect=not_ancestor):
            rc, summary, _ = self.invoke("--expect-head", reviewed)
        self.assertEqual(rc, 1)
        self.assertIn("refusing delete", summary)
        self.assertTrue(self.local_branch_exists("review"))
        self.assertTrue(self.remote_branch_exists("review"))

    def test_git_diff_check_uses_landed_range(self) -> None:
        source = (ROOT / "scripts" / "land_and_verify.py").read_text(encoding="utf-8")
        self.assertIn('["git", "diff", "--check", f"{landing.remote}/{landing.master}..HEAD"]', source)


    def test_e2e_steps_get_3600s_and_other_steps_keep_1800s(self) -> None:
        self.assertEqual(land.step_timeout("e2e"), 3600)
        self.assertEqual(land.step_timeout("e2e:csp"), 3600)
        for name, _command in land.FAST_CHECKS:
            self.assertEqual(land.step_timeout(name), 1800, name)

        seen: dict[str, int] = {}

        def fake_run_logged(command: list[str], cwd: Path, log_path: Path,
                            timeout: int = land.STEP_TIMEOUT_S) -> int:
            seen[log_path.name] = timeout
            log_path.parent.mkdir(parents=True, exist_ok=True)
            log_path.write_text("", encoding="utf-8")
            return 0

        node_ok = subprocess.CompletedProcess(["node", "-v"], 0, f"v{land.REQUIRED_NODE_VERSION}\n", "")
        out = self.root / "out-timeouts"
        landing = land.Landing(branch="review", expect_head=None, repo=self.repo, out=out,
                               master="master", remote="origin", start="test")
        with unittest.mock.patch.object(land.subprocess, "run", return_value=node_ok), \
                unittest.mock.patch.object(land, "run_logged", side_effect=fake_run_logged):
            self.assertTrue(land.run_fast_checks(landing, e2e=True))
        self.assertEqual(seen["e2e.log"], 3600)
        self.assertEqual(seen["e2e-csp.log"], 3600)
        others = {name: value for name, value in seen.items() if name not in ("e2e.log", "e2e-csp.log")}
        self.assertEqual(len(others), len(land.FAST_CHECKS))
        self.assertEqual(set(others.values()), {1800})

    def test_timeout_log_reports_the_actual_limit(self) -> None:
        for limit in (1800, 3600):
            log = self.root / f"timeout-{limit}.log"
            proc = unittest.mock.Mock(pid=4242, returncode=-15)
            proc.communicate.side_effect = subprocess.TimeoutExpired(["sleep", "1"], limit)

            with unittest.mock.patch.object(land.subprocess, "Popen", return_value=proc) as popen, \
                    unittest.mock.patch.object(land.os, "killpg"):
                rc = land.run_logged(["sleep", "1"], self.repo, log, timeout=limit)
            self.assertEqual(rc, 1)
            self.assertEqual(proc.communicate.call_args_list[0].kwargs["timeout"], limit)
            self.assertIs(popen.call_args.kwargs["start_new_session"], True)
            self.assertEqual(log.read_text(encoding="utf-8"), f"timeout after {limit}s\n")

    def test_timeout_kills_the_whole_process_group(self) -> None:
        log = self.root / "timeout-group.log"
        proc = unittest.mock.Mock(pid=4242, returncode=-9)
        proc.communicate.side_effect = subprocess.TimeoutExpired(["xvfb-run"], 1800)
        events: list[tuple[str, object, object]] = []

        def record_killpg(pid: int, sig: int) -> None:
            events.append(("killpg", pid, sig))

        def record_wait(timeout: float | None = None) -> int:
            events.append(("wait", timeout, None))
            # The leader ignores SIGTERM and is still running when the grace period ends.
            if sum(1 for event in events if event[0] == "wait") == 1:
                raise subprocess.TimeoutExpired(["xvfb-run"], land.KILL_GRACE_S)
            return -9

        proc.wait.side_effect = record_wait
        with unittest.mock.patch.object(land.subprocess, "Popen", return_value=proc) as popen, \
                unittest.mock.patch.object(land.os, "killpg", side_effect=record_killpg):
            rc = land.run_logged(["xvfb-run", "-a", "playwright", "test"], self.repo, log, timeout=1800)
        self.assertEqual(rc, 1)
        self.assertIs(popen.call_args.kwargs["start_new_session"], True)
        self.assertEqual(events, [
            ("killpg", 4242, signal.SIGTERM),
            ("wait", land.KILL_GRACE_S, None),
            ("killpg", 4242, signal.SIGKILL),
            ("wait", None, None),
        ])
        self.assertEqual(log.read_text(encoding="utf-8"), "timeout after 1800s\n")

    def test_timeout_still_sigkills_the_group_after_the_leader_exits(self) -> None:
        log = self.root / "timeout-leader-exits.log"
        proc = unittest.mock.Mock(pid=4242, returncode=-15)
        proc.communicate.side_effect = subprocess.TimeoutExpired(["xvfb-run"], 3600)
        proc.wait.return_value = -15

        with unittest.mock.patch.object(land.subprocess, "Popen", return_value=proc), \
                unittest.mock.patch.object(land.os, "killpg") as killpg:
            rc = land.run_logged(["xvfb-run", "-a", "playwright", "test"], self.repo, log, timeout=3600)
        self.assertEqual(rc, 1)
        self.assertEqual(killpg.call_args_list, [
            unittest.mock.call(4242, signal.SIGTERM),
            unittest.mock.call(4242, signal.SIGKILL),
        ])
        proc.wait.assert_any_call(timeout=land.KILL_GRACE_S)

    def test_successful_step_returns_its_exit_code_in_a_new_session(self) -> None:
        log = self.root / "ok.log"
        proc = unittest.mock.Mock(pid=4242, returncode=3)
        proc.communicate.return_value = (None, None)

        with unittest.mock.patch.object(land.subprocess, "Popen", return_value=proc) as popen, \
                unittest.mock.patch.object(land.os, "killpg") as killpg:
            rc = land.run_logged(["false"], self.repo, log, timeout=1800)
        self.assertEqual(rc, 3)
        self.assertIs(popen.call_args.kwargs["start_new_session"], True)
        killpg.assert_not_called()


    def test_interrupt_kills_the_process_group_and_propagates(self) -> None:
        log = self.root / "interrupt.log"
        proc = unittest.mock.Mock(pid=4242, returncode=-15)
        proc.communicate.side_effect = KeyboardInterrupt()
        proc.wait.return_value = -15

        with unittest.mock.patch.object(land.subprocess, "Popen", return_value=proc), \
                unittest.mock.patch.object(land.os, "killpg") as killpg:
            with self.assertRaises(KeyboardInterrupt):
                land.run_logged(["xvfb-run", "-a", "playwright", "test"], self.repo, log, timeout=1800)
        self.assertEqual(killpg.call_args_list, [
            unittest.mock.call(4242, signal.SIGTERM),
            unittest.mock.call(4242, signal.SIGKILL),
        ])
        proc.wait.assert_called_with()
        self.assertNotIn("timeout after", log.read_text(encoding="utf-8"))

    def test_kill_process_group_reaps_even_if_killpg_is_not_permitted(self) -> None:
        proc = unittest.mock.Mock(pid=4242, returncode=-15)
        proc.wait.return_value = -15

        with unittest.mock.patch.object(land.os, "killpg", side_effect=PermissionError) as killpg:
            land.kill_process_group(proc)
        self.assertEqual(killpg.call_count, 2)
        proc.wait.assert_called_with()

    @unittest.skipUnless(os.name == "posix", "process groups need POSIX")
    def test_timeout_kills_a_real_child_and_grandchild(self) -> None:
        log = self.root / "real-timeout.log"
        pid_file = self.root / "pids.txt"
        script = f'sleep 60 & echo $$ $! > "{pid_file}"; wait'
        try:
            with unittest.mock.patch.object(land, "KILL_GRACE_S", 0.5):
                rc = land.run_logged(["sh", "-c", script], self.repo, log, timeout=1)
            self.assertEqual(rc, 1)
            self.assertEqual(log.read_text(encoding="utf-8"), "timeout after 1s\n")
            pids = [int(value) for value in pid_file.read_text(encoding="utf-8").split()]
            self.assertEqual(len(pids), 2)
            deadline = time.monotonic() + 1.0
            for pid in pids:
                while True:
                    try:
                        os.kill(pid, 0)
                    except ProcessLookupError:
                        break
                    if time.monotonic() > deadline:
                        self.fail(f"pid {pid} survived the timeout")
                    time.sleep(0.05)
        finally:
            # A regression must not leave sleep 60 running.
            if pid_file.exists():
                for value in pid_file.read_text(encoding="utf-8").split():
                    if value.isdigit():
                        try:
                            os.kill(int(value), signal.SIGKILL)
                        except ProcessLookupError:
                            pass

if __name__ == "__main__":
    unittest.main()
