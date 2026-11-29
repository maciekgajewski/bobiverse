from __future__ import annotations

import contextlib
import io
import os
import subprocess
import sys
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
        self.assertEqual(seen[0], ["push", "origin", "master"])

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


if __name__ == "__main__":
    unittest.main()
