#!/usr/bin/env python3
"""Compare a Bob genealogy tree file against the corpus lineage (parent_id).

The tree file is an indented outline of names, one per line (Book 4 front
matter). It is copyrighted source material: this script never bundles it and has
no default path, so pass it explicitly. Output contains names and ids only.

Usage:
  scripts/check_bob_genealogy.py TREE [--chapter B.N] [--root data/narrative] [--json] [--strict]

Indentation may use tabs, spaces or a mix; the space unit is detected (GCD of
space widths) and each tab counts as one level. Ambiguous lines are reported as
warnings. Lineage is the parent_id on each character's introducing record (the
genealogy is a supplement applied to introductions); a later update at or before
the chapter ceiling (default: latest chapter) that sets a different parent_id is
reported as a mismatch too.
Exit status: 0 when there are no mismatches, 1 otherwise, 2 on usage errors.
With --strict it is also 1 for unmapped names, genealogy-only edges and any
indentation or structure warning.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parent.parent

# Genealogy name -> character id where the default (character:<lowercase name>)
# is wrong or ambiguous.
ALIASES: dict[str, str] = {
    "Bob": "character:bob-replicant",
    "Hannibal": "character:hannibal",  # the 1.60 Hannibal, not hannibal-jokers
    "Howard": "character:howard",  # not howard-brodeur
    "Fred": "character:fred",  # not fred-deltan
}


def parse_tree(text: str) -> tuple[list[dict], list[dict]]:
    """Return (nodes, warnings); each node has name, level, line, parent."""
    warnings: list[dict] = []
    text = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00a0", " ")
    rows = []
    for number, line in enumerate(text.split("\n"), 1):
        if not line.strip():
            continue
        lead = re.match(r"[ \t]*", line).group()
        if "\t" in lead and " " in lead:
            warnings.append({"line": number, "issue": "mixed tabs and spaces"})
        rows.append((number, lead, line.strip()))
    tab_only = [n for n, lead, _ in rows if "\t" in lead and " " not in lead]
    space_only = [n for n, lead, _ in rows if " " in lead and "\t" not in lead]
    if tab_only and space_only:
        warnings.append(
            {
                "line": None,
                "issue": "tab-indented and space-indented lines are mixed across the file",
                "tab_lines": len(tab_only),
                "space_lines": len(space_only),
            }
        )
    widths = [len(lead) for _, lead, _ in rows if lead and "\t" not in lead]
    unit = 0
    for width in widths:
        unit = math.gcd(unit, width)
    unit = unit or 1
    nodes: list[dict] = []
    stack: list[tuple[int, str]] = []
    for number, lead, name in rows:
        spaces = len(lead.replace("\t", ""))
        if spaces % unit:
            warnings.append({"line": number, "issue": "indent not a multiple of unit"})
        level = lead.count("\t") + spaces // unit
        if stack and level > stack[-1][0] + 1:
            warnings.append({"line": number, "issue": "indent jumps more than one level"})
            level = stack[-1][0] + 1
        if not stack:
            level = 0
        while stack and stack[-1][0] >= level:
            stack.pop()
        parent = stack[-1][1] if stack else None
        nodes.append({"name": name, "level": level, "line": number, "parent": parent})
        stack.append((level, name))
    roots = [node["name"] for node in nodes if node["parent"] is None]
    if len(roots) != 1:
        warnings.append({"line": None, "issue": f"expected one root, found {len(roots)}"})
    return nodes, warnings


def chapter_key(chapter: str) -> tuple[int, int]:
    book, number = chapter.split(".")
    return int(book), int(number)


def corpus_lineage(root: Path, ceiling: str | None) -> tuple[dict, set, dict]:
    """Return (introducing parent_id by id, known ids, later differing updates by id)."""
    chapters = []
    for path in sorted((root / "chapters").glob("*/*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        chapters.append((chapter_key(record["chapter"]), record))
    chapters.sort(key=lambda item: item[0])
    limit = chapter_key(ceiling) if ceiling else None
    parents: dict[str, str | None] = {}
    known: set[str] = set()
    later: dict[str, list] = {}
    for key, record in chapters:
        if limit and key > limit:
            break
        for entry in record.get("introducing", []):
            if entry["id"].startswith("character:"):
                known.add(entry["id"])
                parents[entry["id"]] = entry.get("parent_id")
        for entry in record.get("updates", []):
            target = entry.get("entity_id", "")
            if target.startswith("character:") and "parent_id" in entry:
                if entry["parent_id"] != parents.get(target):
                    later.setdefault(target, []).append(
                        {"chapter": record["chapter"], "parent_id": entry["parent_id"]}
                    )
    return parents, known, later


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("tree", type=Path, help="genealogy tree file (required)")
    parser.add_argument("--chapter", help="chapter ceiling such as 4.1")
    parser.add_argument("--root", type=Path, default=REPOSITORY_ROOT / "data/narrative")
    parser.add_argument("--json", action="store_true", help="print a JSON report")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="also fail on unmapped names, genealogy-only edges and warnings",
    )
    args = parser.parse_args(argv)
    if args.chapter and not re.fullmatch(r"[1-9][0-9]*\.[1-9][0-9]*", args.chapter):
        parser.error("--chapter must look like 4.1")
    nodes, warnings = parse_tree(args.tree.read_text(encoding="utf-8"))
    parents, known, later = corpus_lineage(args.root, args.chapter)

    def to_id(name: str) -> str:
        return ALIASES.get(name, "character:" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-"))

    report: dict[str, list] = {"matches": [], "mismatches": [], "genealogy_only": [], "unmapped": []}
    for node in nodes:
        child = to_id(node["name"])
        if child not in known:
            report["unmapped"].append({"name": node["name"], "id": child})
            continue
        if node["parent"] is None:
            continue
        expected = to_id(node["parent"])
        actual = parents.get(child)
        row = {"child": child, "genealogy_parent": expected, "corpus_parent": actual}
        if later.get(child):
            row["later_updates"] = later[child]
        if actual == expected and not later.get(child):
            report["matches"].append(row)
        elif actual is None and not later.get(child):
            report["genealogy_only"].append(row)
        else:
            report["mismatches"].append(row)
    summary = {
        "ceiling": args.chapter or "latest",
        "nodes": len(nodes),
        "edges": sum(1 for node in nodes if node["parent"]),
        "warnings": warnings,
        **{key: len(value) for key, value in report.items()},
    }
    if args.json:
        print(json.dumps({"summary": summary, **report}, indent=2))
    else:
        print(json.dumps(summary))
        for key in ("mismatches", "genealogy_only", "unmapped"):
            for row in report[key]:
                print(key, json.dumps(row))
    failed = bool(report["mismatches"])
    if args.strict:
        failed = failed or bool(
            report["unmapped"] or report["genealogy_only"] or warnings
        )
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
