from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import check_bob_genealogy as genealogy  # noqa: E402

SCRIPT = ROOT / "scripts" / "check_bob_genealogy.py"

# Synthetic, fictional trees and corpus only; never book text.
TREE_SPACES = "Bob\r\n\r\n    Bill\r\n        Garfield\r\n    Riker\r\n"
TREE_TABS = "Bob\n\tBill\n\t\tGarfield\n\tRiker\n"


def write_chapter(root: Path, chapter: str, record: dict) -> None:
    book, number = chapter.split(".")
    target = root / "chapters" / book / f"{number}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps({"chapter": chapter, **record}), encoding="utf-8")


def character(identifier: str, parent: str | None = None) -> dict:
    record = {"id": f"character:{identifier}", "name": identifier.title()}
    if parent:
        record["parent_id"] = f"character:{parent}"
    return record


class ParseTreeTests(unittest.TestCase):
    def edges(self, text: str) -> tuple[list[tuple[str, str | None]], list[dict]]:
        nodes, warnings = genealogy.parse_tree(text)
        return [(n["name"], n["parent"]) for n in nodes], warnings

    def test_spaces_with_crlf_and_blank_line(self) -> None:
        edges, warnings = self.edges(TREE_SPACES)
        self.assertEqual(
            edges,
            [("Bob", None), ("Bill", "Bob"), ("Garfield", "Bill"), ("Riker", "Bob")],
        )
        self.assertEqual(warnings, [])

    def test_tabs_match_spaces(self) -> None:
        self.assertEqual(self.edges(TREE_TABS)[0], self.edges(TREE_SPACES)[0])
        self.assertEqual(self.edges(TREE_TABS)[1], [])

    def test_detects_space_unit(self) -> None:
        edges, warnings = self.edges("A\n  B\n    C\n  D\n")
        self.assertEqual(edges[2], ("C", "B"))
        self.assertEqual(edges[3], ("D", "A"))
        self.assertEqual(warnings, [])

    def test_mixed_within_a_line_is_flagged(self) -> None:
        _, warnings = self.edges("A\n\tB\n  \tC\n")
        self.assertTrue(any("mixed tabs and spaces" in w["issue"] for w in warnings))

    def test_mixed_across_lines_is_flagged(self) -> None:
        _, warnings = self.edges("A\n\tB\n    C\n")
        self.assertTrue(any("across the file" in w["issue"] for w in warnings))

    def test_indent_jump_and_second_root_are_flagged(self) -> None:
        _, warnings = self.edges("A\n  B\n      C\nD\n")
        issues = " ".join(w["issue"] for w in warnings)
        self.assertIn("jumps", issues)
        self.assertIn("expected one root", issues)


class CliTests(unittest.TestCase):
    def run_cli(self, tree: str, corpus: dict[str, dict], *args: str) -> tuple[int, dict]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "narrative"
            for chapter, record in corpus.items():
                write_chapter(root, chapter, record)
            tree_path = Path(tmp) / "tree.txt"
            tree_path.write_bytes(tree.encode("utf-8"))
            done = subprocess.run(
                [sys.executable, str(SCRIPT), str(tree_path), "--root", str(root), "--json", *args],
                capture_output=True,
                text=True,
                check=False,
            )
            return done.returncode, json.loads(done.stdout)

    def corpus(self, garfield_parent: str | None = "bill") -> dict[str, dict]:
        return {
            "1.1": {
                "introducing": [
                    character("bob-replicant"),
                    character("bill", "bob-replicant"),
                    character("garfield", garfield_parent),
                    character("riker", "bob-replicant"),
                ]
            }
        }

    def test_all_match(self) -> None:
        code, report = self.run_cli(TREE_SPACES, self.corpus(), "--strict")
        self.assertEqual(code, 0)
        self.assertEqual(report["summary"]["matches"], 3)

    def test_mismatch_fails_without_strict(self) -> None:
        code, report = self.run_cli(TREE_SPACES, self.corpus("riker"))
        self.assertEqual(code, 1)
        self.assertEqual(report["mismatches"][0]["child"], "character:garfield")

    def test_genealogy_only_passes_normally_and_fails_strict(self) -> None:
        corpus = self.corpus(None)
        self.assertEqual(self.run_cli(TREE_SPACES, corpus)[0], 0)
        code, report = self.run_cli(TREE_SPACES, corpus, "--strict")
        self.assertEqual(code, 1)
        self.assertEqual(report["summary"]["genealogy_only"], 1)

    def test_unmapped_name_fails_strict_only(self) -> None:
        tree = TREE_SPACES + "    Nobody\r\n"
        self.assertEqual(self.run_cli(tree, self.corpus())[0], 0)
        code, report = self.run_cli(tree, self.corpus(), "--strict")
        self.assertEqual(code, 1)
        self.assertEqual(report["unmapped"][0]["id"], "character:nobody")

    def test_warning_fails_strict_only(self) -> None:
        tree = "Bob\n\tBill\n    Riker\n"
        self.assertEqual(self.run_cli(tree, self.corpus())[0], 0)
        self.assertEqual(self.run_cli(tree, self.corpus(), "--strict")[0], 1)

    def test_later_update_with_a_different_parent_is_a_mismatch(self) -> None:
        corpus = self.corpus()
        corpus["1.2"] = {"updates": [{"entity_id": "character:garfield", "parent_id": "character:riker"}]}
        code, report = self.run_cli(TREE_SPACES, corpus)
        self.assertEqual(code, 1)
        self.assertEqual(report["mismatches"][0]["later_updates"][0]["chapter"], "1.2")
        # A ceiling before the update ignores it.
        code, _ = self.run_cli(TREE_SPACES, corpus, "--chapter", "1.1")
        self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
