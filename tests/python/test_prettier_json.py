from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import common


PIPELINE_JSON_PATHS = [
    *sorted((ROOT / "data" / "source").glob("*.json")),
    ROOT / "src" / "data" / "nearby-systems.json",
]


def has_unsorted_keys(value: Any) -> bool:
    if isinstance(value, dict):
        keys = list(value.keys())
        if keys != sorted(keys):
            return True
        return any(has_unsorted_keys(item) for item in value.values())
    if isinstance(value, list):
        return any(has_unsorted_keys(item) for item in value)
    return False


def old_writer_bytes(value: Any) -> bytes:
    return (json.dumps(value, indent=2, sort_keys=True) + "\n").encode("utf-8")


class PrettierJsonTest(unittest.TestCase):
    def test_committed_pipeline_json_is_prettier_idempotent(self) -> None:
        # format:check uses the json parser on the committed bytes. Some
        # fixtures keep short objects compact; the pipeline writer expands
        # objects first. Both layouts are valid Prettier output.
        for path in PIPELINE_JSON_PATHS:
            with self.subTest(path=path.relative_to(ROOT)):
                original = path.read_bytes()
                self.assertEqual(common.format_json_bytes(original), original)

    def test_pipeline_json_matches_expanded_prettier_layout(self) -> None:
        # Re-serialize with the writer's indent-2 input, preserving key order.
        # Files whose committed objects are already expanded must match.
        # major-local-systems.json has compact short objects that Prettier
        # preserves, so a load-and-reserialize cannot be byte-identical
        # without rewriting that fixture; leave it untouched.
        compact_object_files = []
        matched = 0
        for path in PIPELINE_JSON_PATHS:
            value = json.loads(path.read_text(encoding="utf-8"))
            rendered = common.prettier_json_bytes(value, sort_keys=False)
            if rendered == path.read_bytes():
                matched += 1
                continue
            compact_object_files.append(path.relative_to(ROOT).as_posix())
        self.assertGreaterEqual(matched, 9)
        self.assertEqual(
            compact_object_files,
            ["data/source/major-local-systems.json"],
        )

    def test_default_writer_matches_sorted_pipeline_outputs(self) -> None:
        # write_json keeps sort_keys=True, matching today's extracts and
        # nearby-systems.json. A generate or offline reconcile of those files
        # must stay byte-identical. system-review.json and
        # major-local-systems.json keep intentional unsorted field order and
        # are not rewritten by generate or reconcile.
        checked = 0
        unsorted = []
        for path in PIPELINE_JSON_PATHS:
            value = json.loads(path.read_text(encoding="utf-8"))
            if has_unsorted_keys(value):
                unsorted.append(path.relative_to(ROOT).as_posix())
                continue
            checked += 1
            with self.subTest(path=path.relative_to(ROOT)):
                self.assertEqual(common.prettier_json_bytes(value), path.read_bytes())
        self.assertGreaterEqual(checked, 9)
        self.assertEqual(
            sorted(unsorted),
            [
                "data/source/major-local-systems.json",
                "data/source/system-review.json",
            ],
        )

    def test_old_writer_does_not_match_every_pipeline_file(self) -> None:
        mismatches = [
            path
            for path in PIPELINE_JSON_PATHS
            if old_writer_bytes(json.loads(path.read_text(encoding="utf-8")))
            != path.read_bytes()
        ]
        self.assertTrue(
            mismatches,
            "old JSON writer unexpectedly matches every pipeline file",
        )
        # The layout mismatch is not limited to the two unsorted review files.
        sorted_mismatches = [
            path
            for path in mismatches
            if not has_unsorted_keys(json.loads(path.read_text(encoding="utf-8")))
        ]
        self.assertTrue(
            sorted_mismatches,
            "old writer only differed on unsorted review files",
        )

    def test_writer_fails_when_pinned_prettier_is_unavailable(self) -> None:
        missing = ROOT / "node_modules" / ".bin" / "prettier-missing"
        with patch.object(common, "PRETTIER_PATH", missing):
            with self.assertRaisesRegex(RuntimeError, "missing or not executable"):
                common.prettier_json_bytes({"example": True})

    def test_failed_prettier_leaves_destination_untouched(self) -> None:
        original = b'{"keep": true}\n'
        stderr = b"SyntaxError: Unexpected token (1:2)\n"
        partial_stdout = b'{"partial":'
        with tempfile.TemporaryDirectory() as tmpdir:
            destination = Path(tmpdir) / "destination.json"
            destination.write_bytes(original)
            failed = subprocess.CompletedProcess(
                args=["prettier", "--parser", "json"],
                returncode=2,
                stdout=partial_stdout,
                stderr=stderr,
            )
            with patch.object(common.subprocess, "run", return_value=failed):
                with self.assertRaises(RuntimeError) as raised:
                    common.write_json(destination, {"example": True})
            self.assertIn("SyntaxError: Unexpected token (1:2)", str(raised.exception))
            self.assertEqual(destination.read_bytes(), original)
            leftovers = [
                path.name
                for path in Path(tmpdir).iterdir()
                if path.name != destination.name
            ]
            self.assertEqual(leftovers, [])


if __name__ == "__main__":
    unittest.main()
