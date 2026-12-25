#!/usr/bin/env python3
"""Generate or check the ADR-0045 animation-point chain.

The leg derivation lives in TypeScript, so this script runs
scripts/generate-animation-points.ts through tsx.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
USAGE = """Usage: generate_animation_points.py [--check] [--root data/narrative] [--output src/data/animation-points.json]

Derives the ADR-0045 animation-point chain and writes src/data/animation-points.json.
--check writes nothing and fails if the committed file differs from a fresh derivation.
"""


def main(argv: list[str]) -> int:
    if "--help" in argv or "-h" in argv:
        print(USAGE, end="")
        return 0
    tsx = ROOT / "node_modules" / ".bin" / "tsx"
    command = [str(tsx), str(ROOT / "scripts" / "generate-animation-points.ts"), *argv]
    return subprocess.run(command, cwd=ROOT, check=False).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
