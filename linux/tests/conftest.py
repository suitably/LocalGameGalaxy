"""Imports from the source tree: the app, and phosh_toolkit from the
sibling checkout (phosh-toolkit docs/toolkit-usage.md, 3c)."""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLKIT = Path(os.environ.get("PHOSH_TOOLKIT", ROOT.parents[1] / "phosh-toolkit")) / "lib"
for path in (str(ROOT), str(TOOLKIT)):
    if path not in sys.path:
        sys.path.insert(0, path)
